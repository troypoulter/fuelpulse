import { describe, expect, it } from "vitest";
import {
  calculateNetSavings50L,
  getFuelFreshness,
  pickBestNearbyStation,
} from "../lib/fuel-freshness";

const NOW = new Date("2026-12-26T12:00:00.000Z");

function isoDaysAgo(days: number): string {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

describe("getFuelFreshness", () => {
  it("marks prices younger than 3 days as fresh", () => {
    const freshness = getFuelFreshness(isoDaysAgo(1), NOW);
    expect(freshness).toMatchObject({
      tier: "fresh",
      isStale: false,
      warning: null,
    });
    expect(freshness.label).toMatch(/ago|just now/);
  });

  it("marks 3 to 7 day prices as aging", () => {
    expect(getFuelFreshness(isoDaysAgo(3), NOW).tier).toBe("aging");
    expect(getFuelFreshness(isoDaysAgo(7), NOW).tier).toBe("aging");
    expect(getFuelFreshness(isoDaysAgo(5), NOW).isStale).toBe(false);
  });

  it("marks prices older than 7 days as stale with a pump warning", () => {
    const freshness = getFuelFreshness(isoDaysAgo(8), NOW);
    expect(freshness.tier).toBe("stale");
    expect(freshness.isStale).toBe(true);
    expect(freshness.warning).toBe("May have changed — check at pump");
    expect(getFuelFreshness(isoDaysAgo(15), NOW).tier).toBe("stale");
    expect(getFuelFreshness(isoDaysAgo(30), NOW).tier).toBe("stale");
  });

  it("marks prices older than 30 days as expired", () => {
    const freshness = getFuelFreshness(isoDaysAgo(31), NOW);
    expect(freshness.tier).toBe("expired");
    expect(freshness.isStale).toBe(true);
    expect(freshness.warning).toMatch(/30 days/);
  });

  it("treats missing or invalid timestamps as expired", () => {
    expect(getFuelFreshness(null, NOW).tier).toBe("expired");
    expect(getFuelFreshness("not-a-date", NOW).isStale).toBe(true);
  });
});

describe("pickBestNearbyStation", () => {
  const staleCheap = {
    id: 1,
    prices: { E10: 179.9 },
    updated: { E10: isoDaysAgo(15) },
  };
  const freshDearer = {
    id: 2,
    prices: { E10: 184.5 },
    updated: { E10: isoDaysAgo(1) },
  };
  const aging = {
    id: 3,
    prices: { E10: 183.2 },
    updated: { E10: isoDaysAgo(4) },
  };

  it("does not crown a 15-day-old stale price over a fresh nearby price", () => {
    expect(pickBestNearbyStation([staleCheap, freshDearer], "E10", NOW)?.id).toBe(2);
  });

  it("prefers aging stations over stale ones", () => {
    expect(pickBestNearbyStation([staleCheap, aging], "E10", NOW)?.id).toBe(3);
  });

  it("falls back to the cheapest stale station when every price is stale", () => {
    const older = {
      id: 4,
      prices: { E10: 181.1 },
      updated: { E10: isoDaysAgo(20) },
    };
    expect(pickBestNearbyStation([staleCheap, older], "E10", NOW)?.id).toBe(1);
  });

  it("returns null when no station has the requested fuel", () => {
    expect(pickBestNearbyStation([freshDearer], "LPG", NOW)).toBeNull();
  });
});

describe("calculateNetSavings50L", () => {
  it("computes gross savings on 50L with no detour", () => {
    const result = calculateNetSavings50L({
      stationPriceCents: 180,
      referencePriceCents: 190,
      extraDistanceKm: 0,
    });
    expect(result.grossSavingsDollars).toBe(5);
    expect(result.detourCostDollars).toBe(0);
    expect(result.netSavingsDollars).toBe(5);
    expect(result.label).toBe("Save $5.00 on 50L");
  });

  it("subtracts round-trip detour fuel at the station price", () => {
    const result = calculateNetSavings50L({
      stationPriceCents: 180,
      referencePriceCents: 190,
      extraDistanceKm: 2,
      tankLitres: 50,
      litresPer100Km: 9,
    });
    expect(result.detourFuelLitres).toBeCloseTo(0.36);
    expect(result.detourCostDollars).toBeCloseTo(0.65);
    expect(result.netSavingsDollars).toBeCloseTo(4.35);
    expect(result.label).toBe("Save $4.35 on 50L");
  });

  it("reports when the detour wipes out the pump saving", () => {
    const result = calculateNetSavings50L({
      stationPriceCents: 188,
      referencePriceCents: 190,
      extraDistanceKm: 12,
    });
    expect(result.netSavingsDollars).toBeLessThan(0);
    expect(result.label).toMatch(/Costs \$/);
  });

  it("supports a custom tank size", () => {
    const result = calculateNetSavings50L({
      stationPriceCents: 170,
      referencePriceCents: 180,
      extraDistanceKm: 0,
      tankLitres: 40,
    });
    expect(result.label).toBe("Save $4.00 on 40L");
  });
});
