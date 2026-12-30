import { createClient, type Client } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FeedPrice } from "../lib/fuelApi/types";
import { createIsolatedExampleDb, type IsolatedExampleDb } from "./helpers/isolated-example-db";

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

describe("safe batched pair deletes", () => {
  it("pruneWithdrawnTomorrowPrices uses db.batch with at most PRUNE_PAIR_DELETE_BATCH_SIZE deletes", async () => {
    const isolated = await createIsolatedExampleDb();
    process.env.DATABASE_URL = isolated.url;
    process.env.DATABASE_AUTH_TOKEN = "notarealtoken";
    vi.resetModules();
    const client = createClient({
      url: isolated.url,
      authToken: "notarealtoken",
    });
    const persist = await import("../lib/fuelApi/persist");
    const dbModule = await import("../lib/db");
    const batchSpy = vi.spyOn(dbModule.db, "batch");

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

      batchSpy.mockClear();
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
      for (const call of batchSpy.mock.calls) {
        expect(call[0]?.length ?? 0).toBeLessThanOrEqual(persist.PRUNE_PAIR_DELETE_BATCH_SIZE);
      }
    } finally {
      batchSpy.mockRestore();
      client.close();
      await isolated.cleanup();
    }
  });

  it("does not deactivate stations in a state when the reconcile feed returned zero sites there", async () => {
    const isolated = await createIsolatedExampleDb();
    process.env.DATABASE_URL = isolated.url;
    process.env.DATABASE_AUTH_TOKEN = "notarealtoken";
    vi.resetModules();
    const client = createClient({
      url: isolated.url,
      authToken: "notarealtoken",
    });
    const persist = await import("../lib/fuelApi/persist");

    const qldCode = "QLD-RECONCILE-GUARD";
    const saCode = "SA-RECONCILE-GUARD";

    try {
      for (const [code, state] of [
        [qldCode, "QLD"],
        [saCode, "SA"],
      ] as const) {
        await client.execute({
          sql: `INSERT INTO stations (id, name, address, code, brand, latitude, longitude, source, state, isActive)
                VALUES (?, 'Test', '1 Test St', ?, 'BP', -27.4, 153.0, 'informed_sources', ?, 1)
                ON CONFLICT(code) DO UPDATE SET isActive = 1, state = excluded.state`,
          args: [code === qldCode ? 9999902 : 9999903, code, state],
        });
      }

      const result = await persist.deactivateMissingStations(
        "informed_sources",
        [{ code: qldCode, state: "QLD" }],
        1,
      );

      expect(result.skipped).toBe(false);
      expect(result.deactivated).toBe(0);

      const saRow = await client.execute("SELECT isActive FROM stations WHERE code = ?", [saCode]);
      expect(Number(saRow.rows[0]?.isActive)).toBe(1);
    } finally {
      client.close();
      await isolated.cleanup();
    }
  });

  it("pruneUnreportedFuelsForReports batch-deletes without large OR trees", async () => {
    const isolated = await createIsolatedExampleDb();
    process.env.DATABASE_URL = isolated.url;
    process.env.DATABASE_AUTH_TOKEN = "notarealtoken";
    vi.resetModules();
    const client = createClient({
      url: isolated.url,
      authToken: "notarealtoken",
    });
    const persist = await import("../lib/fuelApi/persist");
    const dbModule = await import("../lib/db");
    const batchSpy = vi.spyOn(dbModule.db, "batch");

    const stationCode = "NSW-PAIR-DELETE-TEST";
    const fuels = ["U91", "P95", "P98", "DL", "PDL", "LPG", "E10", "E85", "B20", "EV"] as const;

    try {
      await client.execute({
        sql: `INSERT INTO stations (id, name, address, code, brand, latitude, longitude, source, isActive)
              VALUES (9999901, 'Test', '1 Test St', ?, 'BP', -33.8, 151.0, 'nsw_fuelcheck', 1)
              ON CONFLICT(code) DO UPDATE SET isActive = 1`,
        args: [stationCode],
      });

      for (const fuelType of fuels) {
        await client.execute({
          sql: `INSERT INTO current_prices (stationCode, fuelType, price, state, lastUpdatedUTC)
                VALUES (?, ?, 199.9, 'NSW', '2026-12-26T00:00:00.000Z')
                ON CONFLICT(stationCode, fuelType) DO UPDATE SET price = excluded.price`,
          args: [stationCode, fuelType],
        });
      }

      batchSpy.mockClear();
      const result = await persist.pruneUnreportedFuelsForReports([
        { stationCode, fuels: ["E10"] },
      ]);

      expect(result.pruned).toBe(fuels.length - 1);
      expect(batchSpy.mock.calls.length).toBeGreaterThan(0);
      for (const call of batchSpy.mock.calls) {
        expect(call[0]?.length ?? 0).toBeLessThanOrEqual(persist.PRUNE_PAIR_DELETE_BATCH_SIZE);
      }
    } finally {
      batchSpy.mockRestore();
      client.close();
      await isolated.cleanup();
    }
  });
});
