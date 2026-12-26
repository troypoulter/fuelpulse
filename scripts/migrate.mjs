import { createClient } from "@libsql/client";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const defaultMigrationsDir = join(packageRoot, "lib/db/migrations");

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

export async function getAppliedMigrationNames(client) {
  const result = await client.execute("SELECT name FROM _migrations");
  return new Set(result.rows.map((row) => String(row.name)));
}

export async function runMigrations(options = {}) {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  const authToken =
    options.databaseAuthToken ?? process.env.DATABASE_AUTH_TOKEN;
  const migrationsDir = options.migrationsDir ?? defaultMigrationsDir;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to run migrations");
  }

  const client = createClient({
    url: databaseUrl,
    authToken: authToken || undefined,
  });

  await client.execute(MIGRATIONS_TABLE);

  const applied = await getAppliedMigrationNames(client);
  const files = await listMigrationFiles(migrationsDir);

  for (const fileName of files) {
    if (applied.has(fileName)) {
      continue;
    }

    const sql = await readFile(join(migrationsDir, fileName), "utf8");
    const statements = splitSqlStatements(sql);

    for (const statement of statements) {
      await client.execute(statement);
    }

    await client.execute({
      sql: "INSERT INTO _migrations (name, applied_at) VALUES (?, ?)",
      args: [fileName, new Date().toISOString()],
    });
  }

  return client;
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