import { createClient, type Client } from "@libsql/client";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  configureSqliteClient,
  defaultMigrationsDir,
  getAppliedMigrationNames,
  isLocalSqliteDatabaseUrl,
  listMigrationFiles,
  runMigrations,
  runMigrationsOnClient,
} from "../scripts/migrate.mjs";

async function listIndexNames(client: Client) {
  const result = await client.execute(`
    SELECT name FROM sqlite_master
    WHERE type = 'index'
      AND name IN ('stations_lat_lng_idx', 'prices_stationCode_id_idx')
    ORDER BY name
  `);

  return result.rows.map((row) => String(row.name));
}

describe("isLocalSqliteDatabaseUrl", () => {
  it("returns true for local SQLite URLs", () => {
    expect(isLocalSqliteDatabaseUrl("file:./data.db")).toBe(true);
    expect(isLocalSqliteDatabaseUrl("file:/tmp/test.db")).toBe(true);
    expect(isLocalSqliteDatabaseUrl(":memory:")).toBe(true);
  });

  it("returns false for remote libSQL / Turso URLs", () => {
    expect(isLocalSqliteDatabaseUrl("libsql://my-db-user.turso.io")).toBe(false);
    expect(isLocalSqliteDatabaseUrl("https://my-db-user.turso.io")).toBe(false);
    expect(isLocalSqliteDatabaseUrl("http://127.0.0.1:8080")).toBe(false);
    expect(isLocalSqliteDatabaseUrl("wss://my-db-user.turso.io")).toBe(false);
    expect(isLocalSqliteDatabaseUrl("ws://127.0.0.1:8080")).toBe(false);
  });
});

describe("runMigrationsOnClient", () => {
  it("skips all writes when every migration file is already recorded", async () => {
    const files = await listMigrationFiles(defaultMigrationsDir);
    const executed: string[] = [];
    const client = {
      execute: async (statement: string | { sql: string }) => {
        const sql = typeof statement === "string" ? statement : statement.sql;
        executed.push(sql);
        if (sql.includes("SELECT name FROM _migrations")) {
          return { rows: files.map((name) => ({ name })) };
        }
        throw new Error(`Unexpected write: ${sql}`);
      },
      close: async () => {},
    };

    await runMigrationsOnClient(client as unknown as Client, {
      databaseUrl: "libsql://example.turso.io",
      migrationsDir: defaultMigrationsDir,
    });

    expect(executed).toEqual(["SELECT name FROM _migrations"]);
  });

  it("skips pending work when Turso reads are BLOCKED and skipIfUnavailable is set", async () => {
    const error = new Error("BLOCKED: SQL read operations are blocked");
    (error as Error & { code: string }).code = "BLOCKED";
    const client = {
      execute: async () => {
        throw error;
      },
      close: async () => {},
    };

    await expect(
      runMigrationsOnClient(client as unknown as Client, {
        databaseUrl: "libsql://example.turso.io",
        migrationsDir: defaultMigrationsDir,
        skipIfUnavailable: true,
      }),
    ).resolves.toBe(client);
  });

  it("does not record a migration when writes are BLOCKED mid-apply", async () => {
    const files = await listMigrationFiles(defaultMigrationsDir);
    const applied = files.filter((name) => name !== "0007_ensure_hot_path_indexes.sql");
    const recorded: string[] = [];
    const blocked = new Error("BLOCKED: SQL write operations are blocked");
    (blocked as Error & { code: string }).code = "BLOCKED";

    const client = {
      execute: async (statement: string | { sql: string }) => {
        const sql = typeof statement === "string" ? statement : statement.sql;
        if (sql.includes("SELECT name FROM _migrations")) {
          return { rows: applied.map((name) => ({ name })) };
        }
        if (sql.includes("INSERT OR IGNORE INTO _migrations")) {
          recorded.push(sql);
          throw blocked;
        }
        if (
          /CREATE INDEX IF NOT EXISTS/i.test(sql) ||
          /CREATE TABLE IF NOT EXISTS _migrations/i.test(sql)
        ) {
          throw blocked;
        }
        throw new Error(`Unexpected statement: ${sql}`);
      },
      close: async () => {},
    };

    await runMigrationsOnClient(client as unknown as Client, {
      databaseUrl: "libsql://example.turso.io",
      migrationsDir: defaultMigrationsDir,
      skipIfUnavailable: true,
    });

    expect(recorded).toEqual([]);
  });
});

describe("configureSqliteClient", () => {
  it("skips PRAGMA statements for remote database URLs", async () => {
    const executed: string[] = [];
    const client = {
      execute: async (statement: string | { sql: string }) => {
        executed.push(typeof statement === "string" ? statement : statement.sql);
        return { rows: [] };
      },
    };

    await configureSqliteClient(client as unknown as Client, "libsql://example.turso.io");

    expect(executed).toEqual([]);
  });

  it("applies busy_timeout and WAL for local file databases", async () => {
    const executed: string[] = [];
    const client = {
      execute: async (statement: string | { sql: string }) => {
        executed.push(typeof statement === "string" ? statement : statement.sql);
        return { rows: [] };
      },
    };

    await configureSqliteClient(client as unknown as Client, "file:/tmp/fuelpulse.db");

    expect(executed).toEqual(["PRAGMA busy_timeout = 5000", "PRAGMA journal_mode = WAL"]);
  });
});

describe("database migrations", () => {
  let databasePath: string;
  let databaseUrl: string;

  beforeAll(async () => {
    databasePath = await mkdtemp(join(tmpdir(), "fuelpulse-migrate-"));
    databaseUrl = `file:${join(databasePath, `${randomUUID()}.db`)}`;

    const client = createClient({ url: databaseUrl });
    await client.batch([
      `CREATE TABLE stations (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        state TEXT,
        address TEXT NOT NULL,
        code TEXT NOT NULL UNIQUE,
        brand TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE prices (
        id INTEGER PRIMARY KEY,
        stationCode TEXT NOT NULL,
        fuelType TEXT NOT NULL,
        price REAL NOT NULL,
        state TEXT,
        lastUpdatedRaw TEXT NOT NULL,
        lastUpdatedUTC TEXT NOT NULL,
        createdAt TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      `INSERT INTO stations (id, name, state, address, code, brand, latitude, longitude)
       VALUES (1, 'Bondi Beach 7-Eleven', 'NSW', 'Campbell Parade', '1001', '7-Eleven', -33.89, 151.27)`,
      `INSERT INTO prices (stationCode, fuelType, price, state, lastUpdatedRaw, lastUpdatedUTC)
       VALUES ('1001', 'E10', 189.9, 'NSW', '01/01/2026 10:00:00', '2026-01-01T00:00:00Z')`,
      `INSERT INTO prices (stationCode, fuelType, price, state, lastUpdatedRaw, lastUpdatedUTC)
       VALUES ('1001', 'E10', 185.5, 'NSW', '02/01/2026 10:00:00', '2026-01-02T00:00:00Z')`,
    ]);
    await client.close();
  });

  afterAll(async () => {
    await rm(databasePath, { recursive: true, force: true });
  });

  it("applies search indexes and the zero-loss multi-state migration", async () => {
    const client = await runMigrations({
      databaseUrl,
      migrationsDir: defaultMigrationsDir,
    });

    expect(await listIndexNames(client)).toEqual([
      "prices_stationCode_id_idx",
      "stations_lat_lng_idx",
    ]);

    const applied = await getAppliedMigrationNames(client);
    expect(applied.has("0001_search_indexes.sql")).toBe(true);
    expect(applied.has("0002_multi_state.sql")).toBe(true);
    expect(applied.has("0003_station_hours.sql")).toBe(true);
    expect(applied.has("0004_tomorrow_prices.sql")).toBe(true);
    expect(applied.has("0005_price_history_daily.sql")).toBe(true);

    const historyTable = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'price_history_daily'",
    );
    expect(historyTable.rows[0]?.name).toBe("price_history_daily");

    const tomorrowTable = await client.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tomorrow_prices'",
    );
    expect(tomorrowTable.rows[0]?.name).toBe("tomorrow_prices");

    const stations = await client.execute("SELECT COUNT(*) AS count FROM stations");
    const prices = await client.execute("SELECT COUNT(*) AS count FROM prices");
    expect(Number(stations.rows[0]?.count)).toBe(1);
    expect(Number(prices.rows[0]?.count)).toBe(2);

    const current = await client.execute(
      "SELECT price FROM current_prices WHERE stationCode = '1001' AND fuelType = 'E10'",
    );
    expect(Number(current.rows[0]?.price)).toBe(185.5);

    const station = await client.execute(
      "SELECT source, externalId, isActive, priceDelayHours, openingHours, is24Hours FROM stations WHERE code = '1001'",
    );
    expect(station.rows[0]?.source).toBe("nsw_fuelcheck");
    expect(station.rows[0]?.externalId).toBe("1001");
    expect(Number(station.rows[0]?.isActive)).toBe(1);
    expect(Number(station.rows[0]?.priceDelayHours)).toBe(0);
    expect(station.rows[0]?.openingHours).toBeNull();
    expect(station.rows[0]?.is24Hours).toBeNull();

    await client.close();
  });

  it("is idempotent on a second run", async () => {
    const firstClient = await runMigrations({
      databaseUrl,
      migrationsDir: defaultMigrationsDir,
    });
    const firstApplied = await getAppliedMigrationNames(firstClient);
    await firstClient.close();

    const secondClient = await runMigrations({
      databaseUrl,
      migrationsDir: defaultMigrationsDir,
    });
    const secondApplied = await getAppliedMigrationNames(secondClient);

    expect(secondApplied).toEqual(firstApplied);
    expect(await listIndexNames(secondClient)).toEqual([
      "prices_stationCode_id_idx",
      "stations_lat_lng_idx",
    ]);
    await secondClient.close();
  });
});
