import { createClient } from "@libsql/client";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const defaultMigrationsDir = join(packageRoot, "lib/db/migrations");
export const SQLITE_BUSY_TIMEOUT_MS = 5000;

const MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS _migrations (
  name TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
)`;

export function splitSqlStatements(sql) {
  const withoutComments = sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");

  return withoutComments
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
}

export async function listMigrationFiles(migrationsDir = defaultMigrationsDir) {
  const entries = await readdir(migrationsDir);
  return entries.filter((name) => name.endsWith(".sql")).sort();
}

export function isLocalSqliteDatabaseUrl(url) {
  return typeof url === "string" && (url.startsWith("file:") || url === ":memory:");
}

export function isSqliteBusyError(error) {
  const message = error instanceof Error ? error.message : String(error);
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  return (
    code === "SQLITE_BUSY" ||
    /SQLITE_BUSY|database is locked/i.test(message)
  );
}

export async function executeWithBusyRetry(client, statement, attempts = 6) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await client.execute(statement);
    } catch (error) {
      lastError = error;
      if (!isSqliteBusyError(error) || attempt >= attempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
    }
  }
  throw lastError;
}

export async function configureSqliteClient(client, databaseUrl) {
  if (isLocalSqliteDatabaseUrl(databaseUrl)) {
    await executeWithBusyRetry(
      client,
      `PRAGMA busy_timeout = ${SQLITE_BUSY_TIMEOUT_MS}`,
    );
    await executeWithBusyRetry(client, "PRAGMA journal_mode = WAL");
  }
}

export async function getAppliedMigrationNames(client) {
  const result = await executeWithBusyRetry(
    client,
    "SELECT name FROM _migrations",
  );
  return new Set(result.rows.map((row) => String(row.name)));
}

export function isWriteBlockedError(error) {
  const message = error instanceof Error ? error.message : String(error);
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  return (
    code === "BLOCKED" ||
    /BLOCKED|write operations are forbidden|writes are blocked/i.test(message)
  );
}

function isMissingMigrationsTableError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table:\s*_migrations/i.test(message);
}

export async function readAppliedMigrationsState(client) {
  try {
    const applied = await getAppliedMigrationNames(client);
    return { kind: "ok", applied };
  } catch (error) {
    if (isMissingMigrationsTableError(error)) {
      return { kind: "no_table" };
    }
    throw error;
  }
}

export function listPendingMigrationFiles(files, applied) {
  return files.filter((fileName) => !applied.has(fileName));
}

function formatWriteBlockedError(pendingFiles) {
  const list = pendingFiles.length ? pendingFiles.join(", ") : "schema setup";
  return new Error(
    `Cannot apply pending migration(s): ${list}. Database write operations are blocked.`,
  );
}

export async function runMigrationsOnClient(client, options = {}) {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL ?? "";
  const migrationsDir = options.migrationsDir ?? defaultMigrationsDir;

  await configureSqliteClient(client, databaseUrl);

  const files = await listMigrationFiles(migrationsDir);
  const state = await readAppliedMigrationsState(client);

  if (state.kind === "ok") {
    const pending = listPendingMigrationFiles(files, state.applied);
    if (pending.length === 0) {
      return client;
    }
  }

  try {
    await executeWithBusyRetry(client, MIGRATIONS_TABLE);
  } catch (error) {
    if (isWriteBlockedError(error)) {
      const pending =
        state.kind === "no_table"
          ? files
          : listPendingMigrationFiles(files, state.applied);
      throw formatWriteBlockedError(pending);
    }
    throw error;
  }

  const applied = await getAppliedMigrationNames(client);

  for (const fileName of files) {
    if (applied.has(fileName)) {
      continue;
    }

    const sql = await readFile(join(migrationsDir, fileName), "utf8");
    const statements = splitSqlStatements(sql);

    for (const statement of statements) {
      try {
        await executeWithBusyRetry(client, statement);
      } catch (error) {
        if (isWriteBlockedError(error)) {
          throw formatWriteBlockedError([fileName]);
        }
        throw error;
      }
    }

    try {
      await executeWithBusyRetry(client, {
        sql: "INSERT OR IGNORE INTO _migrations (name, applied_at) VALUES (?, ?)",
        args: [fileName, new Date().toISOString()],
      });
    } catch (error) {
      if (isWriteBlockedError(error)) {
        throw formatWriteBlockedError([fileName]);
      }
      throw error;
    }
  }

  return client;
}

export async function runMigrations(options = {}) {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  const authToken =
    options.databaseAuthToken ?? process.env.DATABASE_AUTH_TOKEN;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to run migrations");
  }

  const client = createClient({
    url: databaseUrl,
    authToken: authToken || undefined,
  });

  return runMigrationsOnClient(client, { ...options, databaseUrl });
}

async function main() {
  await runMigrations();
  console.log("Database migrations applied successfully.");
}

const isCli =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isCli) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
