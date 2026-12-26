import type { SnapshotStation } from "./snapshot";

// Type-only import keeps snapshot generation and the freshness filter decoupled at runtime.

export const MAX_PRICE_AGE_DAYS = 30;
export const MAX_PRICE_AGE_MS = MAX_PRICE_AGE_DAYS * 24 * 60 * 60 * 1000;

const NON_FUEL_TYPES = new Set(["EV", "LNG", "H2"]);

export function isFuelPriceType(fuelType: string): boolean {
  return !NON_FUEL_TYPES.has(fuelType.toUpperCase());
}

export function isPositiveFuelPrice(price: number): boolean {
  return Number.isFinite(price) && price > 0;
}

export function isFreshTimestamp(
  stamp: string | null | undefined,
  now = new Date(),
  maxAgeMs = MAX_PRICE_AGE_MS,
): boolean {
  if (!stamp) return false;
  const parsed = Date.parse(stamp);
  if (!Number.isFinite(parsed)) return false;
  return now.getTime() - parsed <= maxAgeMs;
}

export function isLiveFuelPrice(options: {
  fuelType: string;
  price: number;
  lastUpdatedUTC?: string | null;
  now?: Date;
}): boolean {
  return (
    isFuelPriceType(options.fuelType) &&
    isPositiveFuelPrice(options.price) &&
    isFreshTimestamp(options.lastUpdatedUTC, options.now)
  );
}

export function filterLiveFuelPrices<
  T extends {
    fuelType: string;
    price: number;
    lastUpdatedUTC?: string | null;
  },
>(rows: T[], now = new Date()): T[] {
  return rows.filter((row) =>
    isLiveFuelPrice({
      fuelType: row.fuelType,
      price: row.price,
      lastUpdatedUTC: row.lastUpdatedUTC,
      now,
    }),
  );
}

export function sanitizeSnapshotStation(
  station: SnapshotStation,
  now = new Date(),
): SnapshotStation | null {
  const prices: Record<string, number> = {};
  const updated: Record<string, string> = {};

  for (const [fuelType, price] of Object.entries(station.prices)) {
    const stamp = station.updated[fuelType];
    if (
      !isLiveFuelPrice({
        fuelType,
        price,
        lastUpdatedUTC: stamp,
        now,
      })
    ) {
      continue;
    }
    prices[fuelType] = price;
    if (stamp) updated[fuelType] = stamp;
  }

  if (Object.keys(prices).length === 0) return null;

  const next: SnapshotStation = {
    ...station,
    prices,
    updated,
  };

  if (station.tomorrow) {
    const tomorrow: Record<string, number> = {};
    for (const [fuelType, price] of Object.entries(station.tomorrow)) {
      if (isFuelPriceType(fuelType) && isPositiveFuelPrice(price)) {
        tomorrow[fuelType] = price;
      }
    }
    if (Object.keys(tomorrow).length > 0) next.tomorrow = tomorrow;
    else delete next.tomorrow;
  }

  return next;
}

export function sanitizeSnapshotStations(
  stations: SnapshotStation[],
  now = new Date(),
): SnapshotStation[] {
  return stations.flatMap((station) => {
    const next = sanitizeSnapshotStation(station, now);
    return next ? [next] : [];
  });
}
