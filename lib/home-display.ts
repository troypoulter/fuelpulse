import type { DiscountSettings } from "./discounts";
import type { StationWithPricesAndDistance } from "./db/schema";
import {
  calculateNetSavings50L,
  getFuelFreshness,
  pickBestNearbyStation,
  type FuelFreshness,
  type FuelFreshnessTier,
  type NearbyStationLike,
} from "./fuel-freshness";
import { stationNetPrice } from "./search-local";

export const MEANINGFUL_TANK_SAVINGS_DOLLARS = 0.5;

export function stationFuelStamp(
  station: StationWithPricesAndDistance,
  fuelType: string,
): string | null {
  return (
    station.prices.find((price) => price.fuelType === fuelType)?.lastUpdatedUTC ??
    null
  );
}

export function stationFuelFreshness(
  station: StationWithPricesAndDistance,
  fuelType: string,
  now: Date = new Date(),
): FuelFreshness {
  return getFuelFreshness(stationFuelStamp(station, fuelType), now);
}

export function searchStationNearbyLike(
  station: StationWithPricesAndDistance,
  fuelType: string,
  discounts?: DiscountSettings | null,
): NearbyStationLike | null {
  const price = stationNetPrice(station, fuelType, discounts);
  if (price === undefined) return null;
  return {
    id: station.id,
    prices: { [fuelType]: price },
    updated: { [fuelType]: stationFuelStamp(station, fuelType) },
  };
}

export function pickBestNearbySearchStation(
  stations: StationWithPricesAndDistance[],
  fuelType: string,
  discounts?: DiscountSettings | null,
  now: Date = new Date(),
): StationWithPricesAndDistance | null {
  const mapped = stations.flatMap((station) => {
    const nearby = searchStationNearbyLike(station, fuelType, discounts);
    return nearby ? [nearby] : [];
  });
  const picked = pickBestNearbyStation(mapped, fuelType, now);
  if (!picked || picked.id == null) return null;
  return stations.find((station) => station.id === picked.id) ?? null;
}

export function extraDetourKm(
  stationDistanceKm: number,
  closestDistanceKm: number,
): number {
  if (!Number.isFinite(stationDistanceKm) || !Number.isFinite(closestDistanceKm)) {
    return 0;
  }
  return Math.max(0, stationDistanceKm - closestDistanceKm);
}

export function formatNearbyTankSavings(options: {
  stationPriceCents: number;
  areaAverageCents: number;
  extraDistanceKm?: number;
  tankLitres?: number;
  litresPer100Km?: number;
}): string | null {
  if (
    !Number.isFinite(options.stationPriceCents) ||
    !Number.isFinite(options.areaAverageCents)
  ) {
    return null;
  }
  const tankLitres = options.tankLitres ?? 50;
  const result = calculateNetSavings50L({
    stationPriceCents: options.stationPriceCents,
    referencePriceCents: options.areaAverageCents,
    extraDistanceKm: options.extraDistanceKm ?? 0,
    tankLitres,
    litresPer100Km: options.litresPer100Km,
  });
  if (result.netSavingsDollars < MEANINGFUL_TANK_SAVINGS_DOLLARS) return null;
  return `Save ~$${result.netSavingsDollars.toFixed(2)} / ${tankLitres}L`;
}

export function mapPinFreshnessClass(tier: FuelFreshnessTier | null | undefined): string {
  if (tier === "aging") return "fuel-price-pill-aging";
  if (tier === "stale" || tier === "expired") return "fuel-price-pill-stale";
  return "";
}

export function isPreferredFreshnessTier(
  tier: FuelFreshnessTier | null | undefined,
): boolean {
  return tier === "fresh" || tier === "aging";
}
