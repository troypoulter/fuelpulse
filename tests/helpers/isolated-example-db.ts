import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { refreshExampleDatabase } from "../../scripts/refresh-example-db.mjs";
import { runMigrations } from "../../scripts/migrate.mjs";

const EXAMPLE_DB_PATH = join(process.cwd(), "fuelpulse_example.db");

export type IsolatedExampleDb = {
  dir: string;
  path: string;
  url: string;
  cleanup: () => Promise<void>;
};

export async function createIsolatedExampleDb(options?: {
  refreshDates?: boolean;
}): Promise<IsolatedExampleDb> {
  const dir = await mkdtemp(join(tmpdir(), "fuelpulse-"));
  const path = join(dir, `${randomUUID()}.db`);
  await copyFile(EXAMPLE_DB_PATH, path);

  const url = `file:${path}`;
  process.env.DATABASE_URL = url;
  process.env.DATABASE_AUTH_TOKEN = "notarealtoken";
  process.env.SKIP_ENV_VALIDATION = "true";

  const migrated = await runMigrations({ databaseUrl: url });
  await migrated.close();

  if (options?.refreshDates !== false) {
    await refreshExampleDatabase({ databaseUrl: url });
  }

  return {
    dir,
    path,
    url,
    cleanup: async () => {
      await rm(dir, { recursive: true, force: true });
    },
  };
}
