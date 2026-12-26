import {
  filterRepresentativeHistory,
  MIN_REPRESENTATIVE_HISTORY_DAYS,
} from "./history-quality";
import { median } from "./search-local";

export const PETROL_CYCLE_FUELS = ["E10", "U91", "P95", "P98"] as const;
export const DIESEL_FUELS = ["DL", "PDL"] as const;
export const LPG_FUELS = ["LPG"] as const;

export type FuelClass = "petrol" | "diesel" | "lpg" | "other";

export type PriceCyclePoint = {
  date?: string;
  median: number;
  min: number;
  max: number;
  p10?: number;
  p90?: number;
  stationCount?: number;
};

export type WindowStats = {
  min: number;
  max: number;
  median: number;
  average: number;
};

export type BuyingAdviceKind =
  | "near-low"
  | "rising"
  | "falling"
  | "high"
  | "typical"
  | "below-average"
  | "steady"
  | "elevated"
  | "insufficient";

export type BuyingAdviceBadge =
  | "Near low"
  | "Rising"
  | "Falling"
  | "High"
  | "Typical"
  | "Below average"
  | "Steady"
  | "Elevated"
  | "Building history";

export type BuyingAdvice = {
  kind: BuyingAdviceKind;
  badge: BuyingAdviceBadge;
  guidance: string;
  fillHint: string;
  fuelClass: FuelClass;
  window30: WindowStats | null;
  window90: WindowStats | null;
  delta3d: number | null;
  delta7d: number | null;
  trough14d: number | null;
  vsTrough14d: number | null;
};

const NEAR_LOW_CENTS = 2;
const NEAR_HIGH_CENTS = 2.5;
const RISING_CENTS = 3;
const FALLING_CENTS = 2;
const DIESEL_BAND_CENTS = 2;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function cents(value: number): string {
  return `${Math.abs(round1(value)).toFixed(1)}c`;
}

export function classifyFuel(fuelType?: string | null): FuelClass {
  const code = (fuelType ?? "").trim().toUpperCase();
  if ((PETROL_CYCLE_FUELS as readonly string[]).includes(code)) return "petrol";
  if ((DIESEL_FUELS as readonly string[]).includes(code)) return "diesel";
  if ((LPG_FUELS as readonly string[]).includes(code)) return "lpg";
  return fuelType ? "other" : "petrol";
}

export function windowStats(points: PriceCyclePoint[]): WindowStats | null {
  if (points.length === 0) return null;
  const medians = points.map((point) => point.median);
  const lows = points.map((point) => point.p10 ?? point.min);
  const highs = points.map((point) => point.p90 ?? point.max);
  return {
    min: Math.min(...lows),
    max: Math.max(...highs),
    median: median(medians),
    average: medians.reduce((sum, value) => sum + value, 0) / medians.length,
  };
}

function shiftDay(day: string, delta: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function lastNDays(series: PriceCyclePoint[], days: number): PriceCyclePoint[] {
  if (series.length === 0) return [];
  const latest = series[series.length - 1]!;
  if (latest.date) {
    const start = shiftDay(latest.date, -(days - 1));
    const sliced = series.filter((point) => !point.date || point.date >= start);
    if (sliced.length > 0) return sliced;
  }
  return series.slice(-days);
}

function pointOnOrBefore(series: PriceCyclePoint[], daysAgo: number): PriceCyclePoint | null {
  if (series.length === 0) return null;
  const latest = series[series.length - 1]!;
  if (latest.date) {
    const target = shiftDay(latest.date, -daysAgo);
    for (let i = series.length - 1; i >= 0; i -= 1) {
      const point = series[i]!;
      if (point.date && point.date <= target) return point;
    }
  }
  const index = series.length - 1 - daysAgo;
  return index >= 0 ? (series[index] ?? null) : (series[0] ?? null);
}

function troughMedian(series: PriceCyclePoint[], days: number): number | null {
  const window = lastNDays(series, days);
  if (window.length === 0) return null;
  return Math.min(...window.map((point) => point.median));
}

function statsFromLegacy(stats: {
  low: number;
  average: number;
  high: number;
  latestMedian: number;
}): WindowStats {
  return {
    min: stats.low,
    max: stats.high,
    median: stats.latestMedian,
    average: stats.average,
  };
}

function dieselLikeAdvice(options: {
  price: number;
  fuelClass: "diesel" | "lpg" | "other";
  window30: WindowStats | null;
  window90: WindowStats | null;
  delta3d: number | null;
  delta7d: number | null;
  trough14d: number | null;
}): BuyingAdvice {
  const { price, fuelClass, window30, window90, delta3d, delta7d, trough14d } = options;
  const reference = window30 ?? window90;
  const noun = fuelClass === "lpg" ? "LPG" : fuelClass === "diesel" ? "Diesel" : "This fuel";
  const vsAvg = reference ? round1(price - reference.average) : 0;
  const vsTrough14d = trough14d == null ? null : round1(price - trough14d);

  let kind: BuyingAdviceKind = "steady";
  let badge: BuyingAdviceBadge = "Steady";
  let guidance = `${noun} prices are steady — fill when convenient.`;
  let fillHint = "Fair time to fill";

  if (reference && (vsAvg <= -DIESEL_BAND_CENTS || price <= reference.min + NEAR_LOW_CENTS)) {
    kind = "below-average";
    badge = "Below average";
    guidance = `${noun} is below the recent average.`;
    fillHint = "Below average";
  } else if (
    reference &&
    (vsAvg >= DIESEL_BAND_CENTS || price >= reference.max - NEAR_HIGH_CENTS)
  ) {
    kind = "elevated";
    badge = "Elevated";
    guidance = `${noun} is elevated versus the recent average.`;
    fillHint = "Elevated";
  }

  if (delta7d != null && Math.abs(delta7d) >= 1) {
    const direction = delta7d > 0 ? "up" : "down";
    guidance = `${guidance} ${noun} is ${direction} ${cents(delta7d)} over the past week.`;
  }

  return {
    kind,
    badge,
    guidance,
    fillHint,
    fuelClass,
    window30,
    window90,
    delta3d,
    delta7d,
    trough14d,
    vsTrough14d,
  };
}

function hasMeaningfulSpan(window: WindowStats | null): boolean {
  return window != null && window.max - window.min >= 6;
}

function petrolAdvice(options: {
  price: number;
  latestMedian: number;
  window30: WindowStats | null;
  window90: WindowStats | null;
  delta3d: number | null;
  delta7d: number | null;
  trough14d: number | null;
  hasSeries: boolean;
}): BuyingAdvice {
  const { price, latestMedian, window30, window90, delta3d, delta7d, trough14d, hasSeries } =
    options;
  const vsTrough14d =
    hasSeries && trough14d != null ? round1(latestMedian - trough14d) : null;
  const nearLow =
    window30 != null &&
    (hasMeaningfulSpan(window30)
      ? price <= window30.min + NEAR_LOW_CENTS
      : price <= window30.min + 0.6);
  const nearHigh =
    (hasMeaningfulSpan(window30) &&
      window30 != null &&
      price >= window30.max - NEAR_HIGH_CENTS) ||
    (hasMeaningfulSpan(window90) &&
      window90 != null &&
      price >= window90.max - NEAR_HIGH_CENTS);
  const rising =
    hasSeries &&
    ((vsTrough14d != null && vsTrough14d >= RISING_CENTS) ||
      (delta7d != null && delta7d >= RISING_CENTS) ||
      (delta3d != null && delta3d >= RISING_CENTS));
  const falling =
    hasSeries &&
    ((delta7d != null && delta7d <= -FALLING_CENTS) ||
      (delta3d != null && delta3d <= -FALLING_CENTS)) &&
    (window30 == null || price > window30.min + NEAR_LOW_CENTS);

  const base = {
    fuelClass: "petrol" as const,
    window30,
    window90,
    delta3d,
    delta7d,
    trough14d,
    vsTrough14d,
  };

  if (nearHigh) {
    return {
      ...base,
      kind: "high",
      badge: "High",
      guidance: "Top up only — near recent highs",
      fillHint: "Top up only",
    };
  }

  if (rising) {
    const weekMove = delta7d != null && delta7d >= RISING_CENTS ? delta7d : vsTrough14d;
    const climb =
      weekMove != null && weekMove >= RISING_CENTS ? weekMove : (delta3d ?? RISING_CENTS);
    const period =
      delta7d != null && delta7d >= RISING_CENTS
        ? "this week"
        : "from the recent low";
    return {
      ...base,
      kind: "rising",
      badge: "Rising",
      guidance: `Up ${cents(climb)} ${period} — fill soon before it climbs further`,
      fillHint: "Fill soon",
    };
  }

  if (nearLow) {
    return {
      ...base,
      kind: "near-low",
      badge: "Near low",
      guidance: "Fill now — near the 30-day low",
      fillHint: "Fill now",
    };
  }

  if (falling) {
    return {
      ...base,
      kind: "falling",
      badge: "Falling",
      guidance: "Prices are dropping — wait if you can",
      fillHint: "Wait if you can",
    };
  }

  return {
    ...base,
    kind: "typical",
    badge: "Typical",
    guidance: "Prices are mid-range and steady",
    fillHint: "Fair time to fill",
  };
}

export function insufficientHistoryDetail(dayCount: number): string {
  const days = Math.max(0, dayCount);
  const noun = days === 1 ? "day" : "days";
  return `Only ${days} ${noun} of price history so far — check back once a full week is recorded`;
}

function insufficientAdvice(options: {
  fuelClass: FuelClass;
  dayCount: number;
}): BuyingAdvice {
  return {
    kind: "insufficient",
    badge: "Building history",
    guidance: insufficientHistoryDetail(options.dayCount),
    fillHint: "Early data",
    fuelClass: options.fuelClass,
    window30: null,
    window90: null,
    delta3d: null,
    delta7d: null,
    trough14d: null,
    vsTrough14d: null,
  };
}

export function buyingAdvice(options: {
  price: number;
  fuelType?: string | null;
  series?: PriceCyclePoint[] | null;
  stats?: {
    low: number;
    average: number;
    high: number;
    latestMedian: number;
  } | null;
}): BuyingAdvice {
  const rawSeries = options.series ?? [];
  const series = filterRepresentativeHistory(rawSeries);
  const fuelClass = classifyFuel(options.fuelType);
  if (rawSeries.length > 0 && series.length < MIN_REPRESENTATIVE_HISTORY_DAYS) {
    return insufficientAdvice({ fuelClass, dayCount: series.length });
  }
  const window30 = series.length
    ? windowStats(lastNDays(series, 30))
    : options.stats
      ? statsFromLegacy(options.stats)
      : null;
  const window90 = series.length
    ? windowStats(lastNDays(series, 90))
    : options.stats
      ? statsFromLegacy(options.stats)
      : null;

  const latestMedian = series.length
    ? series[series.length - 1]!.median
    : (options.stats?.latestMedian ?? options.price);
  const earlier3 = series.length ? pointOnOrBefore(series, 3) : null;
  const earlier7 = series.length ? pointOnOrBefore(series, 7) : null;
  const delta3d = earlier3 ? round1(latestMedian - earlier3.median) : null;
  const delta7d = earlier7 ? round1(latestMedian - earlier7.median) : null;
  const trough14d = series.length ? troughMedian(series, 14) : (window30?.min ?? null);

  if (fuelClass === "diesel" || fuelClass === "lpg" || fuelClass === "other") {
    return dieselLikeAdvice({
      price: options.price,
      fuelClass,
      window30,
      window90,
      delta3d,
      delta7d,
      trough14d,
    });
  }

  return petrolAdvice({
    price: options.price,
    latestMedian,
    window30,
    window90,
    delta3d,
    delta7d,
    trough14d,
    hasSeries: series.length > 0,
  });
}
