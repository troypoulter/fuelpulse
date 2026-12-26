import { createClient, type Client } from "@libsql/client";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  defaultMigrationsDir,
  getAppliedMigrationNames,
  runMigrations,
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

describe("database migrations", () => {
  let databasePath: string;
  let databaseUrl: string;

  beforeAll(async () => {
    databasePath = await mkdtemp(join(tmpdir(), "fuelpulse-migrate-"));
    databaseUrl = `file:${join(databasePath, "test.db")}`;

    const client = createClient({ url: databaseUrl });
    await client.batch([
      `CREATE TABLE stations (
        id INTEGER PRIMARY KEY,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL
      )`,
      `CREATE TABLE prices (
        id INTEGER PRIMARY KEY,
        stationCode TEXT NOT NULL
      )`,
    ]);
    await client.close();
  });

  afterAll(async () => {
    await rm(databasePath, { recursive: true, force: true });
  });

  it("applies 0001_search_indexes.sql and records _migrations", async () => {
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