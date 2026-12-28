import { describe, expect, it } from "vitest";
import {
  formatLocalAverageChip,
  formatLocalPriceComparison,
  freshAwareNearbyNetPrices,
  markerPercentOnRange,
  summariseLocalFuelPrices,
} from "../lib/local-price-context";
import type { StationWithPricesAndDistance } from "../lib/db/schema";

function stubStation(
  id: number,
  price: number,
  daysAgo: number,
): StationWithPricesAndDistance {
  const stamp = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  return {
    id,
    name: `Station ${id}`,
    state: "NSW",
    address: "1 Test St",
    code: String(id),
    brand: "BP",
    latitude: -33.89,
    longitude: 151.27,
    createdAt: null,
    source: "snapshot",
    externalId: String(id),
    isActive: true,
    priceDelayHours: 0,
    openingHours: null,
    is24Hours: null,
    distance: 1,
    prices: [
      {
        id: 0,
        stationCode: String(id),
        fuelType: "E10",
        price,
        state: "NSW",
        lastUpdatedRaw: stamp,
        lastUpdatedUTC: stamp,
        createdAt: stamp,
      },
    ],
  };
}

describe("local price context", () => {
  it("summarises local min, max, and average", () => {
    expect(summariseLocalFuelPrices([190, 200, 210])).toEqual({
      low: 190,
      high: 210,
      average: 200,
      count: 3,
    });
  });

  it("formats a single local average chip", () => {
    const stats = summariseLocalFuelPrices([192.9, 207.9, 199.5])!;
    expect(
      formatLocalAverageChip({
        stationPriceCents: 192.9,
        stats,
        areaLabel: "Hornsby",
      }),
    ).toEqual({
      label: "7.2c below Hornsby average",
      tone: "below",
    });
  });

  it("describes the cheapest nearby station", () => {
    const stats = summariseLocalFuelPrices([192.9, 207.9, 199.5])!;
    expect(
      formatLocalPriceComparison({ stationPriceCents: 192.9, stats, tankLitres: 50 }),
    ).toBe("Cheapest nearby · 7.2c below local avg");
  });

  it("describes a dearer station with tank cost", () => {
    const stats = summariseLocalFuelPrices([192.9, 207.9, 199.5])!;
    const line = formatLocalPriceComparison({
      stationPriceCents: 207.9,
      stats,
      tankLitres: 50,
    });
    expect(line).toMatch(/15\.0c above cheapest nearby \(192\.9c\)/);
    expect(line).toMatch(/\$7\.50 more for 50L/);
  });

  it("places markers on the local range", () => {
    expect(markerPercentOnRange(200, 190, 210)).toBe(50);
    expect(markerPercentOnRange(190, 190, 210)).toBe(0);
  });

  it("excludes stale prices from fresh-aware stats when fresher prices exist", () => {
    const prices = freshAwareNearbyNetPrices(
      [stubStation(1, 170, 15), stubStation(2, 182, 1)],
      "E10",
    );
    expect(prices).toEqual([182]);
    const stats = summariseLocalFuelPrices(prices);
    expect(stats?.low).toBe(182);
  });
});