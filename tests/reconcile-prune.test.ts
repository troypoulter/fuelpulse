import { createClient } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  COMPLETE_REFRESH_MIN_RATIO,
  fuelsMissingFromRefresh,
  isCompleteProviderRefresh,
  maybePruneRemovedFuels,
} from "../lib/fuelApi/persist";
import { parseSkipSnapshots } from "../lib/fuelApi/reconcile";
import type { FeedSnapshot } from "../lib/fuelApi/types";

const DB_URL = process.env.DATABASE_URL ?? "file:./fuelpulse_example.db";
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

describe("complete provider refresh guard", () => {
  it("requires a non-empty fetch covering at least half of active stations", () => {
    expect(COMPLETE_REFRESH_MIN_RATIO).toBe(0.5);
    expect(
      isCompleteProviderRefresh({
        fetchedStationCount: 0,
        existingActiveStationCount: 2000,
      }),
    ).toBe(false);
    expect(
      isCompleteProviderRefresh({
        fetchedStationCount: 900,
        existingActiveStationCount: 2000,
      }),
    ).toBe(false);
    expect(
      isCompleteProviderRefresh({
        fetchedStationCount: 1000,
        existingActiveStationCount: 2000,
      }),
    ).toBe(true);
    expect(
      isCompleteProviderRefresh({
        fetchedStationCount: 12,
        existingActiveStationCount: 0,
      }),
    ).toBe(true);
  });

  it("identifies discontinued fuels that a complete refresh no longer reports", () => {
    expect(fuelsMissingFromRefresh(["E10", "P95"], ["E10", "U91", "P95"])).toEqual([
      "U91",
    ]);
    expect(fuelsMissingFromRefresh(["E10"], ["E10"])).toEqual([]);
  });

  it("parses skipSnapshots query flags", () => {
    expect(parseSkipSnapshots("true")).toBe(true);
    expect(parseSkipSnapshots("1")).toBe(true);
    expect(parseSkipSnapshots("false")).toBe(false);
    expect(parseSkipSnapshots(null)).toBe(false);
  });
});

describe("prune removed fuels", () => {
  it("skips pruning when the provider refresh looks partial or failed", async () => {
    const result = await maybePruneRemovedFuels(partialSnapshot, 2000);
    expect(result).toEqual({
      skipped: true,
      pruned: 0,
      fetched: 1,
      existing: 2000,
    });
  });

  it("does not treat an empty fetch as a complete refresh", async () => {
    const result = await maybePruneRemovedFuels(
      { ...partialSnapshot, stations: [], prices: [] },
      2000,
    );
    expect(result.skipped).toBe(true);
    expect(result.pruned).toBe(0);
  });
});

describe("prune removed fuels against current_prices", () => {
  const client = createClient({
    url: DB_URL,
    authToken: process.env.DATABASE_AUTH_TOKEN ?? "notarealtoken",
  });

  beforeAll(async () => {
    process.env.SKIP_ENV_VALIDATION = "true";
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
  });

  afterAll(async () => {
    await client.execute({
      sql: "DELETE FROM current_prices WHERE stationCode = ?",
      args: [STATION_CODE],
    });
    await client.execute({
      sql: "DELETE FROM stations WHERE code = ?",
      args: [STATION_CODE],
    });
    await client.close();
  });

  async function seedFuels() {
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
          "2026-12-25T00:00:00.000Z",
        ],
      });
    }
  }

  it("keeps discontinued fuels when the refresh is incomplete", async () => {
    await seedFuels();
    const result = await maybePruneRemovedFuels(partialSnapshot, 2000);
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

  it("prunes discontinued fuels after a complete successful refresh", async () => {
    await seedFuels();
    const result = await maybePruneRemovedFuels(partialSnapshot, 1);
    expect(result.skipped).toBe(false);
    expect(result.pruned).toBeGreaterThan(0);
    const remaining = await client.execute({
      sql: "SELECT fuelType FROM current_prices WHERE stationCode = ? ORDER BY fuelType",
      args: [STATION_CODE],
    });
    expect(remaining.rows.map((row) => String(row.fuelType))).toEqual(["E10"]);
  });
});

