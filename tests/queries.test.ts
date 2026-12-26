import { beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@libsql/client";
import { haversineDistance } from "../lib/utils";

const DB_URL = process.env.DATABASE_URL ?? "file:./fuelpulse_example.db";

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

describe("search queries", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL;
    process.env.DATABASE_AUTH_TOKEN = "notarealtoken";
    process.env.SKIP_ENV_VALIDATION = "true";

    const client = createClient({ url: DB_URL });
    await client.execute(`
      CREATE INDEX IF NOT EXISTS stations_lat_lng_idx
        ON stations (latitude, longitude)
    `);
    await client.execute(`
      CREATE INDEX IF NOT EXISTS prices_stationCode_id_idx
        ON prices (stationCode, id)
    `);
  });

  it("counts stations without loading every row", async () => {
    const { getStationCount } = await import("../lib/db/queries");
    await expect(getStationCount()).resolves.toBe(60);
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

  it("loads a station page with the latest price for each fuel type", async () => {
    const { getStationWithLatestPrices } = await import("../lib/db/queries");
    const station = await getStationWithLatestPrices(1);
    expect(station?.name).toBe("Bondi Beach 7-Eleven");
    expect(station?.prices.length).toBe(6);
  });
});
