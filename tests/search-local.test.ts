import { describe, expect, it } from "vitest";
import type { StateSnapshot } from "../lib/snapshot";
import { filterSnapshotStations } from "../lib/search-local";

function snapshot(stations: StateSnapshot["stations"]): StateSnapshot[] {
  return [
    {
      state: "NSW",
      etag: "x",
      stationCount: stations.length,
      updatedAt: "2026-12-26T00:00:00Z",
      stations,
    },
  ];
}

function station(
  id: number,
  lat: number,
  lng: number,
  priceCents: number,
): StateSnapshot["stations"][number] {
  return {
    id,
    code: String(id),
    name: `Station ${id}`,
    brand: "Independent",
    address: "Test St NSW",
    state: "NSW",
    lat,
    lng,
    delay: 0,
    prices: { E10: priceCents },
    updated: { E10: "2026-12-26T04:00:00Z" },
  };
}

describe("filterSnapshotStations sort", () => {
  const origin = { lat: -33.89, lng: 151.27 };
  const bounds = {
    minLat: -34.5,
    maxLat: -33.3,
    minLng: 150.5,
    maxLng: 151.9,
  };

  it("uses net trip cost for sort=best instead of raw price", () => {
    const snapshots = snapshot([
      station(1, -33.895, 151.278, 182),
      station(2, -33.78, 151.35, 176),
    ]);
    const byPrice = filterSnapshotStations(snapshots, {
      lat: origin.lat,
      lng: origin.lng,
      radiusKm: 20,
      fuelType: "E10",
      sortBy: "price",
      bounds,
      tankSize: 50,
      consumption: 8,
    });
    expect(byPrice[0]?.id).toBe(2);

    const byBest = filterSnapshotStations(snapshots, {
      lat: origin.lat,
      lng: origin.lng,
      radiusKm: 20,
      fuelType: "E10",
      sortBy: "best",
      bounds,
      tankSize: 50,
      consumption: 8,
    });
    expect(byBest[0]?.id).toBe(1);
  });
});
