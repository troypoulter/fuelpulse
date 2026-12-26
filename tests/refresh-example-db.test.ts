import { createClient } from "@libsql/client";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { refreshExampleDatabase } from "../scripts/refresh-example-db.mjs";
import { runMigrations } from "../scripts/migrate.mjs";

const NOW = new Date("2026-12-26T12:00:00.000Z");

describe("relative example database dates", () => {
  let dir: string;
  let databaseUrl: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "fuelpulse-refresh-"));
    const path = join(dir, `${randomUUID()}.db`);
    await copyFile(join(process.cwd(), "fuelpulse_example.db"), path);
    databaseUrl = `file:${path}`;
    const migrated = await runMigrations({ databaseUrl });
    await migrated.close();
    await refreshExampleDatabase({ databaseUrl, now: NOW });
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes fresh, aging, stale, and expired timestamps relative to now", async () => {
    const client = createClient({ url: databaseUrl });
    const current = await client.execute(
      "SELECT fuelType, lastUpdatedUTC FROM current_prices",
    );
    const currentAges = current.rows.map((row) => {
      const stamp = Date.parse(String(row.lastUpdatedUTC));
      return {
        fuelType: String(row.fuelType),
        age: NOW.getTime() - stamp,
      };
    });
    expect(
      currentAges
        .filter((row) => row.fuelType !== "U91")
        .every((row) => row.age < 3 * 24 * 60 * 60 * 1000),
    ).toBe(true);
    expect(
      currentAges
        .filter((row) => row.fuelType === "U91")
        .every(
          (row) =>
            row.age >= 3 * 24 * 60 * 60 * 1000 &&
            row.age <= 7 * 24 * 60 * 60 * 1000,
        ),
    ).toBe(true);

    const history = await client.execute("SELECT lastUpdatedUTC FROM prices");
    const ages = history.rows.map((row) => {
      const stamp = Date.parse(String(row.lastUpdatedUTC));
      return NOW.getTime() - stamp;
    });

    expect(ages.some((age) => age < 3 * 24 * 60 * 60 * 1000)).toBe(true);
    expect(
      ages.some(
        (age) =>
          age >= 3 * 24 * 60 * 60 * 1000 && age <= 7 * 24 * 60 * 60 * 1000,
      ),
    ).toBe(true);
    expect(
      ages.some(
        (age) =>
          age > 7 * 24 * 60 * 60 * 1000 && age <= 30 * 24 * 60 * 60 * 1000,
      ),
    ).toBe(true);
    expect(ages.some((age) => age > 30 * 24 * 60 * 60 * 1000)).toBe(true);

    const bondi = await client.execute(
      "SELECT lastUpdatedUTC FROM current_prices WHERE stationCode = '1001' AND fuelType = 'E10'",
    );
    const bondiAge =
      NOW.getTime() - Date.parse(String(bondi.rows[0]?.lastUpdatedUTC));
    expect(bondiAge).toBeLessThan(3 * 24 * 60 * 60 * 1000);

    await client.close();
  });
});
