import type { StationWithPricesAndDistance } from "./db/schema";
import type { DiscountSettings } from "./discounts";
import {
  getFuelFreshness,
  isPreferredFreshness,
  type FuelFreshnessTier,
} from "./fuel-freshness";
import { stationNetPrice } from "./search-local";

export type LocalFuelStats = {
  low: number;
  high: number;
  average: number;
  count: number;
};

function stationFuelStamp(
  station: StationWithPricesAndDistance,
  fuelType: string,
): string | null | undefined {
  return station.prices.find((entry) => entry.fuelType === fuelType)?.lastUpdatedUTC;
}

/** Net prices in the same freshness-aware pool as {@link pickBestNearbySearchStation}. */
export function freshAwareNearbyNetPrices(
  stations: StationWithPricesAndDistance[],
  fuelType: string,
  discounts?: DiscountSettings | null,
  now: Date = new Date(),
): number[] {
  const priced = stations.flatMap((station) => {
    const net = stationNetPrice(station, fuelType, discounts);
    if (net === undefined) return [];
    const freshness = getFuelFreshness(stationFuelStamp(station, fuelType), now);
    return [{ net, tier: freshness.tier }];
  });
  if (priced.length === 0) return [];

  const preferred = priced.filter((entry) =>
    isPreferredFreshness(entry.tier as FuelFreshnessTier),
  );
  const pool = preferred.length > 0 ? preferred : priced;
  return pool.map((entry) => entry.net);
}

export function summariseLocalFuelPrices(prices: number[]): LocalFuelStats | null {
  const valid = prices.filter((price) => Number.isFinite(price));
  if (valid.length === 0) return null;
  const low = Math.min(...valid);
  const high = Math.max(...valid);
  const average = valid.reduce((sum, price) => sum + price, 0) / valid.length;
  return { low, high, average, count: valid.length };
}

export function formatLocalAverageChip(options: {
  stationPriceCents: number;
  stats: LocalFuelStats;
  areaLabel?: string;
}): { label: string; tone: "below" | "above" | "inline" } | null {
  const { stationPriceCents, stats } = options;
  const area = options.areaLabel?.trim() || "local";
  const diff = stationPriceCents - stats.average;
  if (Math.abs(diff) < 0.05) {
    return { label: `In line with ${area} average`, tone: "inline" };
  }
  const amount = Math.abs(diff).toFixed(1);
  if (diff < 0) {
    return { label: `${amount}c below ${area} average`, tone: "below" };
  }
  return { label: `${amount}c above ${area} average`, tone: "above" };
}

export function formatLocalPriceComparison(options: {
  stationPriceCents: number;
  stats: LocalFuelStats;
  tankLitres?: number;
}): string {
  const tankLitres = options.tankLitres ?? 50;
  const { stationPriceCents, stats } = options;
  const vsLow = stationPriceCents - stats.low;
  const vsAvg = stationPriceCents - stats.average;

  if (vsLow <= 0.05) {
    const avgBit =
      Math.abs(vsAvg) >= 0.05
        ? ` · ${Math.abs(vsAvg).toFixed(1)}c ${vsAvg < 0 ? "below" : "above"} local avg`
        : "";
    return `Cheapest nearby${avgBit}`;
  }

  const moreForTank = (vsLow / 100) * tankLitres;
  const tankBit =
    moreForTank >= 0.05
      ? ` · ~$${moreForTank.toFixed(2)} more for ${tankLitres}L`
      : "";
  const avgBit =
    Math.abs(vsAvg) >= 0.05
      ? ` · ${Math.abs(vsAvg).toFixed(1)}c ${vsAvg < 0 ? "below" : "above"} local avg`
      : "";
  return `${vsLow.toFixed(1)}c above cheapest nearby (${stats.low.toFixed(1)}c)${tankBit}${avgBit}`;
}

export function markerPercentOnRange(
  value: number,
  low: number,
  high: number,
): number {
  if (!Number.isFinite(value) || !Number.isFinite(low) || !Number.isFinite(high)) {
    return 50;
  }
  if (high <= low) return 50;
  const clamped = Math.min(high, Math.max(low, value));
  return ((clamped - low) / (high - low)) * 100;
}