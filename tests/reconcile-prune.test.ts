import { createClient, type Client } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FeedSnapshot } from "../lib/fuelApi/types";
import {
  createIsolatedExampleDb,
  type IsolatedExampleDb,
} from "./helpers/isolated-example-db";

const STATION_CODE = "NSW-PRUNE-TEST";

const partialSnapshot: FeedSnapshot = {
  source: "nsw_fuelcheck",
  stations: [
    {
      code: "NSW-PRUNE-TEST",
      externalId: "prune-test",
      name: "BP Normanhurst",
      brand: "BP",
      address: "1 Test St, Normanhurst NSW 2076",
      state: "NSW",
      latitude: -33.72,
      longitude: 151.1,
      source: "nsw_fuelcheck",
      priceDelayHours: 0,
    },
  ],
  prices: [
    {
      stationCode: "NSW-PRUNE-TEST",
      fuelType: "E10",
      price: 179.9,
      state: "NSW",
      lastUpdatedRaw: "25/12/2026 10:00:00",
      lastUpdatedUTC: "2026-12-25T00:00:00.000Z",
    },
  ],
};

describe("fuel prune guards and current_prices cleanup", () => {
  let isolated: IsolatedExampleDb;
  let client: Client;
  let persist: typeof import("../lib/fuelApi/persist");
  let parseSkipSnapshots: typeof import("../lib/fuelApi/reconcile").parseSkipSnapshots;

  beforeAll(async () => {
    isolated = await createIsolatedExampleDb();
    persist = await import("../lib/fuelApi/persist");
    ({ parseSkipSnapshots } = await import("../lib/fuelApi/reconcile"));
    client = createClient({
      url: isolated.url,
      authToken: "notarealtoken",
    });
    await client.execute("PRAGMA busy_timeout = 5000");
  });

  afterAll(async () => {
    await client?.close();
    await isolated?.cleanup();
  });

  it("requires a non-empty fetch covering at least half of active stations", () => {
    expect(persist.COMPLETE_REFRESH_MIN_RATIO).toBe(0.5);
    expect(
      persist.isCompleteProviderRefresh({
        fetchedStationCount: 0,
        existingActiveStationCount: 2000,
      }),
    ).toBe(false);
    expect(
      persist.isCompleteProviderRefresh({
        fetchedStationCount: 900,
        existingActiveStationCount: 2000,
      }),
    ).toBe(false);
    expect(
      persist.isCompleteProviderRefresh({
        fetchedStationCount: 1000,
        existingActiveStationCount: 2000,
      }),
    ).toBe(true);
    expect(
      persist.isCompleteProviderRefresh({
        fetchedStationCount: 12,
        existingActiveStationCount: 0,
      }),
    ).toBe(true);
  });

  it("builds per-station fuel reports for batched prune", () => {
    const reports = persist.buildStationFuelReports(partialSnapshot);
    expect(reports).toEqual([
      { stationCode: "NSW-PRUNE-TEST", fuels: ["E10"] },
    ]);
  });

  it("identifies discontinued fuels that a complete refresh no longer reports", () => {
    expect(
      persist.fuelsMissingFromRefresh(["E10", "P95"], ["E10", "U91", "P95"]),
    ).toEqual(["U91"]);
    expect(persist.fuelsMissingFromRefresh(["E10"], ["E10"])).toEqual([]);
  });

  it("parses skipSnapshots query flags", () => {
    expect(parseSkipSnapshots("true")).toBe(true);
    expect(parseSkipSnapshots("1")).toBe(true);
    expect(parseSkipSnapshots("false")).toBe(false);
    expect(parseSkipSnapshots(null)).toBe(false);
  });

  it("skips pruning when the provider refresh looks partial or failed", async () => {
    const result = await persist.maybePruneRemovedFuels(partialSnapshot, 2000);
    expect(result).toEqual({
      skipped: true,
      pruned: 0,
      fetched: 1,
      existing: 2000,
    });
  });

  it("does not treat an empty fetch as a complete refresh", async () => {
    const result = await persist.maybePruneRemovedFuels(
      { ...partialSnapshot, stations: [], prices: [] },
      2000,
    );
    expect(result.skipped).toBe(true);
    expect(result.pruned).toBe(0);
  });

  async function seedStationAndFuels() {
    await client.execute({
      sql: `INSERT OR REPLACE INTO stations (
        name, state, address, code, brand, latitude, longitude, source, isActive, priceDelayHours
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        "BP Normanhurst",
        "NSW",
        "1 Test St, Normanhurst NSW 2076",
        STATION_CODE,
        "BP",
        -33.72,
        151.1,
        "nsw_fuelcheck",
        1,
        0,
      ],
    });
    await client.execute({
      sql: "DELETE FROM current_prices WHERE stationCode = ?",
      args: [STATION_CODE],
    });
    for (const fuelType of ["E10", "U91"]) {
      await client.execute({
        sql: `INSERT INTO current_prices (
          stationCode, fuelType, price, state, lastUpdatedRaw, lastUpdatedUTC
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        args: [
          STATION_CODE,
          fuelType,
          fuelType === "E10" ? 179.9 : 181.9,
          "NSW",
          "25/12/2026 10:00:00",
          new Date().toISOString(),
        ],
      });
    }
  }

  it("keeps discontinued fuels when the refresh is incomplete", async () => {
    await seedStationAndFuels();
    const result = await persist.maybePruneRemovedFuels(partialSnapshot, 2000);
    expect(result.skipped).toBe(true);
    const remaining = await client.execute({
      sql: "SELECT fuelType FROM current_prices WHERE stationCode = ? ORDER BY fuelType",
      args: [STATION_CODE],
    });
    expect(remaining.rows.map((row) => String(row.fuelType))).toEqual([
      "E10",
      "U91",
    ]);
  });

  it("prunes discontinued fuels through the batched report API", async () => {
    await seedStationAndFuels();
    const reports = persist.buildStationFuelReports(partialSnapshot);
    const result = await persist.pruneUnreportedFuelsForReports(reports);
    expect(result.pruned).toBeGreaterThan(0);
    const remaining = await client.execute({
      sql: "SELECT fuelType FROM current_prices WHERE stationCode = ? ORDER BY fuelType",
      args: [STATION_CODE],
    });
    expect(remaining.rows.map((row) => String(row.fuelType))).toEqual(["E10"]);
  });

  it("prunes discontinued fuels after a complete successful refresh", async () => {
    await seedStationAndFuels();
    const result = await persist.maybePruneRemovedFuels(partialSnapshot, 1);
    expect(result.skipped).toBe(false);
    expect(result.pruned).toBeGreaterThan(0);
    const remaining = await client.execute({
      sql: "SELECT fuelType FROM current_prices WHERE stationCode = ? ORDER BY fuelType",
      args: [STATION_CODE],
    });
    expect(remaining.rows.map((row) => String(row.fuelType))).toEqual(["E10"]);
  });
});
