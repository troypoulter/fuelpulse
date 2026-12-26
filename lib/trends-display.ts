import type { DailyHistoryPoint } from "./history";

export type CheapestHistoryDay = {
  date: string;
  median: number;
};

export function cheapestHistoryDay(
  series: DailyHistoryPoint[],
): CheapestHistoryDay | null {
  if (series.length < 7) return null;
  return series.reduce<CheapestHistoryDay | null>((best, point) => {
    if (!best || point.median < best.median) {
      return { date: point.date, median: point.median };
    }
    return best;
  }, null);
}

export function weeklyAverageDelta(series: DailyHistoryPoint[]): number | null {
  if (series.length < 8) return null;
  const latest = series[series.length - 1];
  const weekAgo = series[series.length - 8];
  if (!latest || !weekAgo) return null;
  return Math.round((latest.median - weekAgo.median) * 10) / 10;
}

export function formatHistoryDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function formatWeeklyDelta(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  if (rounded === 0) return "Unchanged vs last week";
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(1)}c vs last week`;
}
