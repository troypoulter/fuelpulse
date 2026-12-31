import { createClient, type Client } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIsolatedExampleDb, type IsolatedExampleDb } from "./helpers/isolated-example-db";

describe("history write windows", () => {
  it("limits incremental rebuilds to the last three days", async () => {
    const { historyWriteStartDay } = await import("../lib/history");
    expect(
      historyWriteStartDay({
        endDay: "2026-12-26",
        days: 90,
        mode: "incremental",
      }),
    ).toBe("2026-12-24");
    expect(
      historyWriteStartDay({
        endDay: "2026-12-26",
        days: 90,
        mode: "full",
      }),
    ).toBe("2026-09-28");
  });
});

describe("incremental history rebuild", () => {
  let isolated: IsolatedExampleDb;
  let client: Client;
  let history: typeof import("../lib/history");

  beforeAll(async () => {
    isolated = await createIsolatedExampleDb();
    history = await import("../lib/history");
    client = createClient({
      url: isolated.url,
      authToken: "notarealtoken",
    });
  });

  afterAll(async () => {
    client.close();
    await isolated.cleanup();
  });

  it("upserts recent days and keeps older stored aggregates", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const old = new Date(`${today}T00:00:00Z`);
    old.setUTCDate(old.getUTCDate() - 10);
    const oldDay = old.toISOString().slice(0, 10);
    await client.execute({
      sql: `INSERT INTO price_history_daily
        (regionKey, fuelType, day, min, p10, median, p90, stationCount, updatedAt)
        VALUES ('sydney', 'E10', ?, 111.1, 111.1, 111.1, 111.1, 12, ?)
        ON CONFLICT(regionKey, fuelType, day) DO UPDATE SET
          median = excluded.median,
          updatedAt = excluded.updatedAt`,
      args: [oldDay, `${oldDay}T00:00:00.000Z`],
    });

    const before = await client.execute({
      sql: "SELECT median, updatedAt FROM price_history_daily WHERE regionKey = 'sydney' AND fuelType = 'E10' AND day = ?",
      args: [oldDay],
    });
    expect(Number(before.rows[0]?.median)).toBe(111.1);

    const result = await history.rebuildPriceHistory({ states: ["NSW"] });
    expect(result.mode).toBe("incremental");
    expect(result.rows).toBeGreaterThan(0);

    const after = await client.execute({
      sql: "SELECT median, updatedAt FROM price_history_daily WHERE regionKey = 'sydney' AND fuelType = 'E10' AND day = ?",
      args: [oldDay],
    });
    expect(Number(after.rows[0]?.median)).toBe(111.1);
    expect(String(after.rows[0]?.updatedAt)).toBe(`${oldDay}T00:00:00.000Z`);

    const recent = await client.execute({
      sql: "SELECT day FROM price_history_daily WHERE regionKey = 'sydney' AND fuelType = 'E10' AND day = ?",
      args: [today],
    });
    expect(recent.rows.length).toBeGreaterThan(0);
  });

  it("rebuilds the full window only when requested", async () => {
    const result = await history.rebuildPriceHistory({
      states: ["NSW"],
      full: true,
    });
    expect(result.mode).toBe("full");
    expect(result.rows).toBeGreaterThan(0);
  });

  it("keeps stations whose last price is older than the incremental window", async () => {
    const today = new Date().toISOString().slice(0, 10);
    await history.rebuildPriceHistory({ states: ["NSW"] });
    const before = await client.execute({
      sql: "SELECT stationCount FROM price_history_daily WHERE regionKey = 'sydney' AND fuelType = 'E10' AND day = ?",
      args: [today],
    });
    const beforeCount = Number(before.rows[0]?.stationCount ?? 0);
    expect(beforeCount).toBeGreaterThan(0);

    const result = await history.rebuildPriceHistory({ states: ["NSW"] });
    expect(result.mode).toBe("incremental");

    const after = await client.execute({
      sql: "SELECT stationCount FROM price_history_daily WHERE regionKey = 'sydney' AND fuelType = 'E10' AND day = ?",
      args: [today],
    });
    expect(Number(after.rows[0]?.stationCount ?? 0)).toBe(beforeCount);
  });
});
