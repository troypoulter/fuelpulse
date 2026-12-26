import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { haversineDistance } from "../lib/utils";
import { PRICE_QUERY_CHUNK_SIZE, chunkArray } from "../lib/chunk";
import {
  createIsolatedExampleDb,
  type IsolatedExampleDb,
} from "./helpers/isolated-example-db";

describe("haversineDistance", () => {
  it("returns ~0 for the same point", () => {
    expect(haversineDistance(-33.89, 151.27, -33.89, 151.27)).toBeCloseTo(0, 5);
  });

  it("measures Bondi Beach to Bondi Junction as a short trip", () => {
    const distance = haversineDistance(-33.8915, 151.2767, -33.891, 151.247);
    expect(distance).toBeGreaterThan(2);
    expect(distance).toBeLessThan(4);
  });
});

describe("query chunking", () => {
  it("splits station codes into batches of 200", () => {
    const codes = Array.from({ length: 450 }, (_, index) => `S${index}`);
    const chunks = chunkArray(codes, PRICE_QUERY_CHUNK_SIZE);
    expect(PRICE_QUERY_CHUNK_SIZE).toBe(200);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(200);
    expect(chunks[1]).toHaveLength(200);
    expect(chunks[2]).toHaveLength(50);
  });
});

describe("search queries", () => {
  let isolated: IsolatedExampleDb;

  beforeAll(async () => {
    isolated = await createIsolatedExampleDb();
  });

  afterAll(async () => {
    await isolated?.cleanup();
  });

  it("counts stations without loading every row", async () => {
    const { getStationCount } = await import("../lib/db/queries");
    await expect(getStationCount()).resolves.toBeGreaterThanOrEqual(63);
  });

  it("returns nearby Bondi stations with one latest price per fuel type", async () => {
    const { searchNearbyStations } = await import("../lib/db/queries");
    const results = await searchNearbyStations({
      lat: -33.8930404,
      lng: 151.2765367,
      radiusKm: 5,
      fuelType: "E10",
      sortBy: "price",
    });

    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(20);
    expect(results[0]?.prices.some((price) => price.fuelType === "E10")).toBe(
      true,
    );

    for (const station of results) {
      const fuelTypes = station.prices.map((price) => price.fuelType);
      expect(new Set(fuelTypes).size).toBe(fuelTypes.length);
    }

    const prices = results.map(
      (station) =>
        station.prices.find((price) => price.fuelType === "E10")?.price ??
        Infinity,
    );
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it("returns results for a wide 50km search without exceeding bind limits", async () => {
    const { searchNearbyStations } = await import("../lib/db/queries");
    const results = await searchNearbyStations({
      lat: -33.8688,
      lng: 151.2093,
      radiusKm: 50,
      fuelType: "E10",
      sortBy: "price",
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(20);
  });

  it("loads latest prices even when more than 200 station codes are requested", async () => {
    const { getLatestPricesForStations } = await import("../lib/db/queries");
    const codes = Array.from({ length: 250 }, (_, index) => `missing-${index}`);
    await expect(getLatestPricesForStations(codes)).resolves.toEqual([]);
  });

  it("loads a station page with the latest price for each fuel type", async () => {
    const { getStationWithLatestPrices } = await import("../lib/db/queries");
    const station = await getStationWithLatestPrices(1);
    expect(station?.name).toBe("Bondi Beach 7-Eleven");
    expect(station?.prices.length).toBe(6);
  });

  it("includes active WA tomorrow prices on the station page payload", async () => {
    const { getStationWithLatestPrices } = await import("../lib/db/queries");
    const station = await getStationWithLatestPrices(62);
    expect(station?.state).toBe("WA");
    expect(station?.tomorrow?.U91).toBeGreaterThan(0);
  });
});
