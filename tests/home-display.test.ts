import { describe, expect, it } from "vitest";
import {
  extraDetourKm,
  formatNearbyTankSavings,
  mapPinFreshnessClass,
  pickBestNearbySearchStation,
  stationFuelFreshness,
} from "../lib/home-display";
import {
  closestHistoryRegion,
  historyRegionOptions,
} from "../lib/regions";
import type { StationWithPricesAndDistance } from "../lib/db/schema";

const NOW = new Date("2026-12-26T12:00:00.000Z");

function isoDaysAgo(days: number): string {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

function station(options: {
  id: number;
  price: number;
  daysAgo: number;
  fuelType?: string;
  distance?: number;
}): StationWithPricesAndDistance {
  const fuelType = options.fuelType ?? "E10";
  return {
    id: options.id,
    name: "BOOST FUEL BARGO",
    state: "NSW",
    address: "1 Example St",
    code: String(options.id),
    brand: "Boost",
    latitude: -33.8,
    longitude: 151.2,
    createdAt: null,
    source: "test",
    externalId: String(options.id),
    isActive: true,
    priceDelayHours: 0,
    openingHours: null,
    is24Hours: null,
    distance: options.distance ?? 1,
    prices: [
      {
        id: 0,
        stationCode: String(options.id),
        fuelType,
        price: options.price,
        state: "NSW",
        lastUpdatedRaw: "",
        lastUpdatedUTC: isoDaysAgo(options.daysAgo),
        createdAt: null,
      },
    ],
  };
}

describe("home display helpers", () => {
  it("picks a fresh nearby station over a cheaper stale price", () => {
    const picked = pickBestNearbySearchStation(
      [
        station({ id: 1, price: 170, daysAgo: 15 }),
        station({ id: 2, price: 182, daysAgo: 1 }),
      ],
      "E10",
      null,
      NOW,
    );
    expect(picked?.id).toBe(2);
  });

  it("falls back to a stale station only when every nearby price is stale", () => {
    const picked = pickBestNearbySearchStation(
      [
        station({ id: 1, price: 170, daysAgo: 15 }),
        station({ id: 2, price: 182, daysAgo: 20 }),
      ],
      "E10",
      null,
      NOW,
    );
    expect(picked?.id).toBe(1);
  });

  it("formats meaningful 50L savings against the area average", () => {
    expect(
      formatNearbyTankSavings({
        stationPriceCents: 180,
        areaAverageCents: 190,
        extraDistanceKm: 0,
        tankLitres: 50,
      }),
    ).toBe("Save ~$5.00 / 50L");
    expect(
      formatNearbyTankSavings({
        stationPriceCents: 189.4,
        areaAverageCents: 190,
        extraDistanceKm: 0,
      }),
    ).toBeNull();
  });

  it("treats extra kilometres beyond the closest station as detour distance", () => {
    expect(extraDetourKm(4.2, 1.1)).toBeCloseTo(3.1);
    expect(extraDetourKm(1.1, 1.1)).toBe(0);
  });

  it("maps freshness tiers onto distinct map pin classes", () => {
    expect(mapPinFreshnessClass("fresh")).toBe("");
    expect(mapPinFreshnessClass("aging")).toBe("fuel-price-pill-aging");
    expect(mapPinFreshnessClass("stale")).toBe("fuel-price-pill-stale");
  });

  it("reads per-fuel freshness from a search station", () => {
    const mixed = station({ id: 3, price: 180, daysAgo: 0.5 });
    mixed.prices.push({
      id: 0,
      stationCode: "3",
      fuelType: "U91",
      price: 186,
      state: "NSW",
      lastUpdatedRaw: "",
      lastUpdatedUTC: isoDaysAgo(5),
      createdAt: null,
    });
    expect(stationFuelFreshness(mixed, "E10", NOW).tier).toBe("fresh");
    expect(stationFuelFreshness(mixed, "U91", NOW).tier).toBe("aging");
  });
});

describe("history region hygiene", () => {
  it("hides cycle areas that do not have history", () => {
    expect(
      historyRegionOptions(["sydney", "nsw", "perth"]).map((region) => region.key),
    ).toEqual(["sydney", "perth", "nsw"]);
    expect(
      historyRegionOptions(["sydney", "perth", "nsw"]).some(
        (region) => region.key === "melbourne",
      ),
    ).toBe(false);
  });

  it("defaults Melbourne to the closest area that actually has history", () => {
    const closest = closestHistoryRegion(-37.8136, 144.9631, [
      "sydney",
      "regional-nsw",
      "nsw",
      "perth",
      "wa",
    ]);
    expect(closest?.key).toBe("sydney");
  });

  it("keeps Greater Sydney when that area already has history", () => {
    expect(
      closestHistoryRegion(-33.87, 151.21, ["sydney", "perth", "nsw"])?.key,
    ).toBe("sydney");
  });
});
