import { filterRepresentativeHistory } from "./history-quality";
import {
  buyingAdvice,
  type BuyingAdvice,
  type PriceCyclePoint,
} from "./price-cycle";

export type PriceVerdictId =
  | "great"
  | "good"
  | "average"
  | "high"
  | "rising"
  | "falling"
  | "typical"
  | "steady"
  | "elevated"
  | "below-average"
  | "insufficient";

export const DEFAULT_HISTORY_DAYS = 90 as const;

export function parseHistoryDays(value?: number | string | null): 30 | 90 {
  return Number(value) === 30 ? 30 : 90;
}

export type PriceVerdict = {
  id: PriceVerdictId;
  label: string;
  detail: string;
  fillHint: string;
  guidance: string;
  badge: string;
  kind: BuyingAdvice["kind"];
  fuelClass: BuyingAdvice["fuelClass"];
  window30: BuyingAdvice["window30"];
  window90: BuyingAdvice["window90"];
  delta3d: number | null;
  delta7d: number | null;
  trough14d: number | null;
  vsTrough14d: number | null;
};

export type HistoryWindowStats = {
  low: number;
  average: number;
  high: number;
  latestMedian: number;
};

export type CycleFillVerdict = {
  label: string;
  detail: string;
  badge: string;
  guidance: string;
  kind: BuyingAdvice["kind"] | "empty";
  fuelClass: BuyingAdvice["fuelClass"] | null;
  window30: BuyingAdvice["window30"];
  window90: BuyingAdvice["window90"];
  delta3d: number | null;
  delta7d: number | null;
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function summariseHistory(
  points: Array<{
    min: number;
    median: number;
    max: number;
    p10?: number;
    p90?: number;
    stationCount?: number;
  }>,
): HistoryWindowStats | null {
  const representative = filterRepresentativeHistory(points);
  if (representative.length === 0) return null;
  const lows = representative.map((point) => point.p10 ?? point.min);
  const highs = representative.map((point) => point.p90 ?? point.max);
  const averages = representative.map((point) => point.median);
  return {
    low: Math.min(...lows),
    average: averages.reduce((sum, value) => sum + value, 0) / averages.length,
    high: Math.max(...highs),
    latestMedian: averages[averages.length - 1] ?? averages[0] ?? 0,
  };
}

function verdictIdFor(advice: BuyingAdvice): PriceVerdictId {
  switch (advice.kind) {
    case "near-low":
      return "great";
    case "rising":
      return "rising";
    case "falling":
      return "falling";
    case "high":
      return "high";
    case "below-average":
      return "below-average";
    case "elevated":
      return "elevated";
    case "steady":
      return "steady";
    case "insufficient":
      return "insufficient";
    default:
      return "typical";
  }
}

function toPriceVerdict(advice: BuyingAdvice): PriceVerdict {
  return {
    id: verdictIdFor(advice),
    label: advice.badge,
    detail: advice.guidance,
    fillHint: advice.fillHint,
    guidance: advice.guidance,
    badge: advice.badge,
    kind: advice.kind,
    fuelClass: advice.fuelClass,
    window30: advice.window30,
    window90: advice.window90,
    delta3d: advice.delta3d,
    delta7d: advice.delta7d,
    trough14d: advice.trough14d,
    vsTrough14d: advice.vsTrough14d,
  };
}

export function priceVerdict(options: {
  price: number;
  stats: HistoryWindowStats;
  regionLabel: string;
  days?: number;
  series?: PriceCyclePoint[] | null;
  fuelType?: string | null;
}): PriceVerdict {
  const advice = buyingAdvice({
    price: options.price,
    fuelType: options.fuelType,
    series: options.series,
    stats: options.stats,
  });
  const verdict = toPriceVerdict(advice);
  if (advice.kind === "insufficient") {
    return verdict;
  }
  if (!options.series?.length && options.regionLabel) {
    const days = parseHistoryDays(options.days ?? DEFAULT_HISTORY_DAYS);
    const vsAvg = round1(options.stats.average - options.price);
    if (advice.kind === "typical" && Math.abs(vsAvg) >= 2) {
      verdict.detail = `${advice.guidance}. ${Math.abs(vsAvg).toFixed(1)}c ${
        vsAvg > 0 ? "below" : "above"
      } ${options.regionLabel} ${days}d avg`;
    }
  }
  return verdict;
}

export function cycleFillVerdict(
  stats: HistoryWindowStats | null,
  regionLabel?: string,
  options?: {
    series?: PriceCyclePoint[] | null;
    fuelType?: string | null;
    price?: number | null;
  },
): CycleFillVerdict {
  if (!stats) {
    return {
      label: regionLabel
        ? `No price history yet for ${regionLabel}`
        : "No price history yet",
      detail: "",
      badge: "",
      guidance: "",
      kind: "empty",
      fuelClass: null,
      window30: null,
      window90: null,
      delta3d: null,
      delta7d: null,
    };
  }

  const price = options?.price ?? stats.latestMedian;
  const advice = buyingAdvice({
    price,
    fuelType: options?.fuelType,
    series: options?.series,
    stats,
  });

  return {
    label: advice.badge,
    detail: advice.guidance,
    badge: advice.badge,
    guidance: advice.guidance,
    kind: advice.kind,
    fuelClass: advice.fuelClass,
    window30: advice.window30,
    window90: advice.window90,
    delta3d: advice.delta3d,
    delta7d: advice.delta7d,
  };
}
