export type FuelFreshnessTier = "fresh" | "aging" | "stale" | "expired";

export type FuelFreshness = {
  tier: FuelFreshnessTier;
  label: string;
  isStale: boolean;
  warning: string | null;
  ageMs: number | null;
};

export type NearbyStationLike = {
  id?: number;
  prices: Record<string, number>;
  updated: Record<string, string | null | undefined>;
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const FRESH_MS = 3 * DAY_MS;
const AGING_MS = 7 * DAY_MS;
const STALE_MS = 30 * DAY_MS;

export const STALE_PRICE_WARNING = "May have changed — check at pump";
export const EXPIRED_PRICE_WARNING = "Price is more than 30 days old — check at pump";

function parseStamp(updatedAt: string | Date | null | undefined): number | null {
  if (!updatedAt) return null;
  const ms = updatedAt instanceof Date ? updatedAt.getTime() : Date.parse(updatedAt);
  return Number.isFinite(ms) ? ms : null;
}

export function formatRelativeAge(ageMs: number): string {
  const safeAge = Math.max(0, ageMs);
  const minutes = Math.round(safeAge / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export function getFuelFreshness(
  updatedAt: string | Date | null | undefined,
  now: Date = new Date(),
): FuelFreshness {
  const stamp = parseStamp(updatedAt);
  if (stamp == null) {
    return {
      tier: "expired",
      label: "unknown age",
      isStale: true,
      warning: EXPIRED_PRICE_WARNING,
      ageMs: null,
    };
  }

  const ageMs = Math.max(0, now.getTime() - stamp);
  const label = formatRelativeAge(ageMs);

  if (ageMs < FRESH_MS) {
    return { tier: "fresh", label, isStale: false, warning: null, ageMs };
  }
  if (ageMs <= AGING_MS) {
    return { tier: "aging", label, isStale: false, warning: null, ageMs };
  }
  if (ageMs <= STALE_MS) {
    return {
      tier: "stale",
      label,
      isStale: true,
      warning: STALE_PRICE_WARNING,
      ageMs,
    };
  }
  return {
    tier: "expired",
    label,
    isStale: true,
    warning: EXPIRED_PRICE_WARNING,
    ageMs,
  };
}

function stationFuelPrice(station: NearbyStationLike, fuelType: string): number | null {
  const price = station.prices[fuelType];
  return typeof price === "number" && Number.isFinite(price) && price > 0 ? price : null;
}

export function isPreferredFreshness(tier: FuelFreshnessTier): boolean {
  return tier === "fresh" || tier === "aging";
}

export function pickBestNearbyStation<T extends NearbyStationLike>(
  stations: T[],
  fuelType: string,
  now: Date = new Date(),
): T | null {
  const priced = stations.flatMap((station) => {
    const price = stationFuelPrice(station, fuelType);
    if (price == null) return [];
    const freshness = getFuelFreshness(station.updated[fuelType], now);
    return [{ station, price, freshness }];
  });

  if (priced.length === 0) return null;

  const preferred = priced.filter((entry) => isPreferredFreshness(entry.freshness.tier));
  const pool = preferred.length > 0 ? preferred : priced;

  pool.sort((left, right) => {
    if (left.price !== right.price) return left.price - right.price;
    const leftAge = left.freshness.ageMs ?? Number.POSITIVE_INFINITY;
    const rightAge = right.freshness.ageMs ?? Number.POSITIVE_INFINITY;
    return leftAge - rightAge;
  });

  return pool[0]?.station ?? null;
}

export type NetSavings50L = {
  tankLitres: number;
  extraDistanceKm: number;
  litresPer100Km: number;
  grossSavingsDollars: number;
  detourFuelLitres: number;
  detourCostDollars: number;
  netSavingsDollars: number;
  label: string;
};

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatDollars(value: number): string {
  return `$${Math.abs(value).toFixed(2)}`;
}

export function calculateNetSavings50L(options: {
  stationPriceCents: number;
  referencePriceCents: number;
  extraDistanceKm: number;
  tankLitres?: number;
  litresPer100Km?: number;
}): NetSavings50L {
  const tankLitres = options.tankLitres ?? 50;
  const litresPer100Km = options.litresPer100Km ?? 9;
  const extraDistanceKm = Math.max(0, options.extraDistanceKm);
  const stationPriceCents = options.stationPriceCents;
  const referencePriceCents = options.referencePriceCents;

  const grossSavingsDollars = roundMoney(
    ((referencePriceCents - stationPriceCents) / 100) * tankLitres,
  );
  const detourFuelLitres = (2 * extraDistanceKm * litresPer100Km) / 100;
  const detourCostDollars = roundMoney(detourFuelLitres * (stationPriceCents / 100));
  const netSavingsDollars = roundMoney(grossSavingsDollars - detourCostDollars);

  let label: string;
  if (netSavingsDollars > 0.004) {
    label = `Save ${formatDollars(netSavingsDollars)} on ${tankLitres}L`;
  } else if (netSavingsDollars < -0.004) {
    label = `Costs ${formatDollars(netSavingsDollars)} more on ${tankLitres}L`;
  } else {
    label = `No saving on ${tankLitres}L`;
  }

  return {
    tankLitres,
    extraDistanceKm,
    litresPer100Km,
    grossSavingsDollars,
    detourFuelLitres,
    detourCostDollars,
    netSavingsDollars,
    label,
  };
}
