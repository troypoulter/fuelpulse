import { createClient, type Client } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FeedPrice } from "../lib/fuelApi/types";
import {
  createIsolatedExampleDb,
  type IsolatedExampleDb,
} from "./helpers/isolated-example-db";

describe("persistPriceChanges", () => {
  let isolated: IsolatedExampleDb;
  let client: Client;
  let persist: typeof import("../lib/fuelApi/persist");

  beforeAll(async () => {
    isolated = await createIsolatedExampleDb();
    persist = await import("../lib/fuelApi/persist");
    client = createClient({
      url: isolated.url,
      authToken: "notarealtoken",
    });
  });

  afterAll(async () => {
    client.close();
    await isolated.cleanup();
  });

  it("skips current_prices upserts when price and lastUpdatedUTC are unchanged", async () => {
    const row = await client.execute(
      `SELECT stationCode, fuelType, price, lastUpdatedUTC, updatedAt
       FROM current_prices
       WHERE state = 'NSW'
       LIMIT 1`,
    );
    const stationCode = String(row.rows[0]?.stationCode ?? "");
    const fuelType = String(row.rows[0]?.fuelType ?? "") as FeedPrice["fuelType"];
    const price = Number(row.rows[0]?.price ?? 0);
    const lastUpdatedUTC = String(row.rows[0]?.lastUpdatedUTC ?? "");
    const updatedAtBefore = String(row.rows[0]?.updatedAt ?? "");
    expect(stationCode).toBeTruthy();

    const beforeHistory = await client.execute(
      "SELECT count(*) AS count FROM prices WHERE stationCode = ? AND fuelType = ?",
      [stationCode, fuelType],
    );
    const historyBefore = Number(beforeHistory.rows[0]?.count ?? 0);

    const result = await persist.persistPriceChanges([
      {
        stationCode,
        fuelType,
        price,
        state: "NSW",
        lastUpdatedRaw: lastUpdatedUTC,
        lastUpdatedUTC,
      },
    ]);

    expect(result.changed).toBe(0);
    expect(result.upserted).toBe(0);

    const after = await client.execute(
      `SELECT updatedAt FROM current_prices
       WHERE stationCode = ? AND fuelType = ?`,
      [stationCode, fuelType],
    );
    expect(String(after.rows[0]?.updatedAt ?? "")).toBe(updatedAtBefore);

    const afterHistory = await client.execute(
      "SELECT count(*) AS count FROM prices WHERE stationCode = ? AND fuelType = ?",
      [stationCode, fuelType],
    );
    expect(Number(afterHistory.rows[0]?.count ?? 0)).toBe(historyBefore);
  });

  it("writes current_prices when only lastUpdatedUTC changes", async () => {
    const row = await client.execute(
      `SELECT stationCode, fuelType, price, lastUpdatedUTC
       FROM current_prices
       WHERE state = 'NSW'
       LIMIT 1`,
    );
    const stationCode = String(row.rows[0]?.stationCode ?? "");
    const fuelType = String(row.rows[0]?.fuelType ?? "") as FeedPrice["fuelType"];
    const price = Number(row.rows[0]?.price ?? 0);
    const lastUpdatedUTC = String(row.rows[0]?.lastUpdatedUTC ?? "");
    const fresher = `${lastUpdatedUTC.slice(0, 10)}T23:59:59.000Z`;
    expect(stationCode).toBeTruthy();
    expect(fresher).not.toBe(lastUpdatedUTC);

    const result = await persist.persistPriceChanges([
      {
        stationCode,
        fuelType,
        price,
        state: "NSW",
        lastUpdatedRaw: fresher,
        lastUpdatedUTC: fresher,
      },
    ]);

    expect(result.changed).toBe(1);
    expect(result.upserted).toBe(1);

    const stored = await client.execute(
      `SELECT lastUpdatedUTC FROM current_prices
       WHERE stationCode = ? AND fuelType = ?`,
      [stationCode, fuelType],
    );
    expect(String(stored.rows[0]?.lastUpdatedUTC ?? "")).toBe(fresher);
  });
});

describe("pruneWithdrawnTomorrowPrices", () => {
  it("deletes withdrawn rows in batches instead of one delete per row", async () => {
    const isolated = await createIsolatedExampleDb();
    const client = createClient({
      url: isolated.url,
      authToken: "notarealtoken",
    });
    const persist = await import("../lib/fuelApi/persist");
    const dbModule = await import("../lib/db");
    const deleteSpy = vi.spyOn(dbModule.db, "delete");

    try {
      const stations = await client.execute(
        "SELECT code FROM stations WHERE state = 'WA' AND isActive = 1 LIMIT 3",
      );
      const codes = stations.rows.map((row) => String(row.code));
      expect(codes.length).toBeGreaterThanOrEqual(2);

      for (const code of codes) {
        await client.execute({
          sql: `INSERT INTO tomorrow_prices (stationCode, fuelType, price, state, effectiveDate, lastUpdatedUTC)
                VALUES (?, 'U91', 199.9, 'WA', '2099-01-01', '2099-01-01T00:00:00.000Z')
                ON CONFLICT(stationCode, fuelType) DO UPDATE SET effectiveDate = excluded.effectiveDate`,
          args: [code],
        });
      }

      const remainingBefore = await client.execute(
        "SELECT count(*) AS count FROM tomorrow_prices WHERE state = 'WA'",
      );
      const totalBefore = Number(remainingBefore.rows[0]?.count ?? 0);
      expect(totalBefore).toBeGreaterThanOrEqual(2);

      deleteSpy.mockClear();
      const keepCode = codes[0]!;
      const result = await persist.pruneWithdrawnTomorrowPrices("WA", [
        {
          stationCode: keepCode,
          fuelType: "U91",
          price: 176.5,
          state: "WA",
          lastUpdatedRaw: "2099-01-01",
          lastUpdatedUTC: "2099-01-01T00:00:00.000Z",
        },
      ]);

      expect(result.pruned).toBe(totalBefore - 1);
      if (result.pruned > 1) {
        expect(deleteSpy.mock.calls.length).toBeLessThan(result.pruned);
      }
    } finally {
      deleteSpy.mockRestore();
      client.close();
      await isolated.cleanup();
    }
  });
});