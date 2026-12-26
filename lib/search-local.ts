import { haversineDistance } from "./utils";
import type { SnapshotStation, StateSnapshot } from "./snapshot";
import type { StationWithPricesAndDistance, Price } from "./db/schema";
import { compareBestNetSavings, DEFAULT_CONSUMPTION } from "./best-sort";
import {
  discountsActive,
  netPriceForStation,
  type DiscountSettings,
} from "./discounts";
import {
  stationMatchesFilters,
  type StationFilterState,
} from "./station-filters";

export function snapshotStationToSearchResult(
  station: SnapshotStation,
  origin: { lat: number; lng: number },
): StationWithPricesAndDistance {
  const prices: Price[] = Object.entries(station.prices).map(
    ([fuelType, price]) => ({
      id: 0,
      stationCode: station.code,
      fuelType,
      price,
      state: station.state,
      lastUpdatedRaw: station.updated[fuelType] ?? "",
      lastUpdatedUTC: station.updated[fuelType] ?? "",
      createdAt: station.updated[fuelType] ?? null,
    }),
  );

  return {
    id: station.id,
    name: station.name,
    state: station.state,
    address: station.address,
    code: station.code,
    brand: station.brand,
    latitude: station.lat,
    longitude: station.lng,
    createdAt: null,
    source: "snapshot",
    externalId: station.code,
    isActive: true,
    priceDelayHours: station.delay,
    openingHours: station.hours ?? null,
    is24Hours: station.h24 === 1 ? 1 : null,
    prices,
    distance: haversineDistance(origin.lat, origin.lng, station.lat, station.lng),
  };
}

export function stationPumpPrice(
  station: StationWithPricesAndDistance,
  fuelType: string,
): number | undefined {
  return station.prices.find((price) => price.fuelType === fuelType)?.price;
}

export function stationNetPrice(
  station: StationWithPricesAndDistance,
  fuelType: string,
  discounts?: DiscountSettings | null,
): number | undefined {
  const pump = stationPumpPrice(station, fuelType);
  if (pump === undefined) return undefined;
  if (!discountsActive(discounts)) return pump;
  return netPriceForStation(pump, discounts, station.brand, station.name).net;
}

export function filterSnapshotStations(
  snapshots: StateSnapshot[],
  filters: {
    lat: number;
    lng: number;
    radiusKm: number;
    fuelType: string;
    sortBy: string;
    favouritesOnly?: boolean;
    favouriteIds?: number[];
    bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number };
    discounts?: DiscountSettings | null;
    stationFilters?: StationFilterState | null;
    tankSize?: number;
    consumption?: number;
    now?: Date;
  },
): StationWithPricesAndDistance[] {
  const origin = { lat: filters.lat, lng: filters.lng };
  const favouriteIds = new Set(filters.favouriteIds ?? []);
  const tankSize = filters.tankSize ?? 50;
  const consumption = filters.consumption ?? DEFAULT_CONSUMPTION;

  const results = snapshots
    .flatMap((snapshot) => snapshot.stations)
    .map((station) => snapshotStationToSearchResult(station, origin))
    .filter((station) => station.prices.some((price) => price.fuelType === filters.fuelType))
    .filter((station) =>
      filters.bounds
        ? station.latitude >= filters.bounds.minLat &&
          station.latitude <= filters.bounds.maxLat &&
          station.longitude >= filters.bounds.minLng &&
          station.longitude <= filters.bounds.maxLng
        : station.distance <= filters.radiusKm,
    )
    .filter((station) =>
      filters.favouritesOnly ? favouriteIds.has(station.id) : true,
    )
    .filter((station) =>
      filters.stationFilters
        ? stationMatchesFilters(station, filters.stationFilters, filters.now)
        : true,
    );

  results.sort((a, b) => {
    if (filters.sortBy === "distance") return a.distance - b.distance;
    const priceA = stationNetPrice(a, filters.fuelType, filters.discounts) ?? Infinity;
    const priceB = stationNetPrice(b, filters.fuelType, filters.discounts) ?? Infinity;
    if (filters.sortBy === "best") {
      return compareBestNetSavings(
        { priceCents: priceA, distanceKm: a.distance },
        { priceCents: priceB, distanceKm: b.distance },
        tankSize,
        consumption,
      );
    }
    return priceA - priceB;
  });

  return results;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
    : (sorted[mid] ?? 0);
}

export function quartileTone(
  price: number,
  prices: number[],
): "cheap" | "mid" | "high" {
  if (prices.length === 0) return "mid";
  const sorted = [...prices].sort((a, b) => a - b);
  const q1 = sorted[Math.floor((sorted.length - 1) * 0.25)] ?? price;
  const med = median(sorted);
  if (price <= q1) return "cheap";
  if (price <= med) return "mid";
  return "high";
}

export function tankSavings(
  price: number,
  baseline: number,
  tankSize: number,
): number {
  return ((baseline - price) / 100) * tankSize;
}
