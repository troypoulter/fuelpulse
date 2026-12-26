export type PriceVerdictId = "great" | "good" | "average" | "high";

export const DEFAULT_HISTORY_DAYS = 90 as const;

export function parseHistoryDays(value?: number | string | null): 30 | 90 {
  return Number(value) === 30 ? 30 : 90;
}

export type PriceVerdict = {
  id: PriceVerdictId;
  label: "Near 30d low" | "Near 90d low" | "Great price" | "Good price" | "Average" | "High";
  detail: string;
  fillHint: "Fill now" | "Fair time to fill" | "Wait if you can";
};

export type HistoryWindowStats = {
  low: number;
  average: number;
  high: number;
  latestMedian: number;
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function summariseHistory(
  points: Array<{ min: number; median: number; max: number; p10?: number; p90?: number }>,
): HistoryWindowStats | null {
  if (points.length === 0) return null;
  const lows = points.map((point) => point.p10 ?? point.min);
  const highs = points.map((point) => point.p90 ?? point.max);
  const averages = points.map((point) => point.median);
  return {
    low: Math.min(...lows),
    average: averages.reduce((sum, value) => sum + value, 0) / averages.length,
    high: Math.max(...highs),
    latestMedian: averages[averages.length - 1] ?? averages[0] ?? 0,
  };
}

export function priceVerdict(options: {
  price: number;
  stats: HistoryWindowStats;
  regionLabel: string;
  days?: number;
}): PriceVerdict {
  const days = parseHistoryDays(options.days ?? DEFAULT_HISTORY_DAYS);
  const { price, stats, regionLabel } = options;
  const vsAvg = round1(stats.average - price);
  const vsLow = round1(price - stats.low);
  const nearLow = price <= stats.low + 2 || vsLow <= 2;
  const belowAvg = vsAvg >= 2;
  const aboveAvg = vsAvg <= -2;

  if (nearLow) {
    return {
      id: "great",
      label: vsLow <= 2 ? (days === 30 ? "Near 30d low" : "Near 90d low") : "Great price",
      detail:
        vsLow <= 2
          ? `Within 2c of the ${days}d low`
          : `${Math.abs(vsAvg).toFixed(1)}c below ${regionLabel} ${days}d avg`,
      fillHint: "Fill now",
    };
  }

  if (belowAvg) {
    return {
      id: "good",
      label: "Good price",
      detail: `${vsAvg.toFixed(1)}c below ${regionLabel} ${days}d avg`,
      fillHint: "Fill now",
    };
  }

  if (!aboveAvg) {
    return {
      id: "average",
      label: "Average",
      detail: `In line with the ${regionLabel} ${days}d avg`,
      fillHint: "Fair time to fill",
    };
  }

  return {
    id: "high",
    label: "High",
    detail: `${Math.abs(vsAvg).toFixed(1)}c above ${regionLabel} ${days}d avg`,
    fillHint: "Wait if you can",
  };
}

export function cycleFillVerdict(
  stats: HistoryWindowStats | null,
  regionLabel?: string,
): {
  label: string;
  detail: string;
} {
  if (!stats) {
    return {
      label: regionLabel
        ? `No price history yet for ${regionLabel}`
        : "No price history yet",
      detail: "",
    };
  }
  const span = Math.max(1, stats.high - stats.low);
  const position = (stats.latestMedian - stats.low) / span;
  if (position <= 0.28) {
    return {
      label: "Good time to fill",
      detail: "The local median is sitting near the recent low.",
    };
  }
  if (position >= 0.72) {
    return {
      label: "Prices are elevated",
      detail: "The local median is closer to the recent high. Wait if you can.",
    };
  }
  return {
    label: "Prices are mid-cycle",
    detail: "The local median is around the recent average.",
  };
}
