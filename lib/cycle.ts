import { median } from "./search-local";

export type CyclePoint = {
  date: string;
  median: number;
  min: number;
  max: number;
};

export type CycleVerdictId = "bottom" | "hike" | "falling";

export type CycleVerdict = {
  id: CycleVerdictId;
  label: "Bottom of cycle — fill up" | "Hike starting — fill today" | "Prices falling — wait";
};

export type HikeWatch = {
  detected: boolean;
  jumpedShare: number;
  jumpedCount: number;
  stationCount: number;
  thresholdCents: number;
};

export const HIKE_JUMP_CENTS = 15;
export const HIKE_SHARE = 0.15;

export function detectHikeWatch(
  currentPrices: number[],
  previousPrices: number[],
  options?: { jumpCents?: number; share?: number },
): HikeWatch {
  const jumpCents = options?.jumpCents ?? HIKE_JUMP_CENTS;
  const share = options?.share ?? HIKE_SHARE;
  const stationCount = Math.min(currentPrices.length, previousPrices.length);
  if (stationCount === 0) {
    return {
      detected: false,
      jumpedShare: 0,
      jumpedCount: 0,
      stationCount: 0,
      thresholdCents: jumpCents,
    };
  }

  const areaMedian = median(currentPrices.slice(0, stationCount));
  let jumpedCount = 0;
  for (let i = 0; i < stationCount; i += 1) {
    const current = currentPrices[i] ?? 0;
    const previous = previousPrices[i] ?? current;
    const jumped = current - previous >= jumpCents;
    const aboveMedian = current >= areaMedian + jumpCents;
    if (jumped && aboveMedian) jumpedCount += 1;
  }

  const jumpedShare = jumpedCount / stationCount;
  return {
    detected: jumpedShare >= share,
    jumpedShare,
    jumpedCount,
    stationCount,
    thresholdCents: jumpCents,
  };
}

export function cycleVerdict(
  series: CyclePoint[],
  hike: HikeWatch,
): CycleVerdict {
  if (hike.detected) {
    return { id: "hike", label: "Hike starting — fill today" };
  }

  if (series.length < 2) {
    return { id: "bottom", label: "Bottom of cycle — fill up" };
  }

  const latest = series[series.length - 1]!;
  const window = series.slice(-14);
  const lows = window.map((point) => point.median);
  const low = Math.min(...lows);
  const high = Math.max(...lows);
  const earlier = series[Math.max(0, series.length - 8)]!;
  const trend = latest.median - earlier.median;

  if (latest.median <= low + 2.5 || latest.median <= low + (high - low) * 0.25) {
    return { id: "bottom", label: "Bottom of cycle — fill up" };
  }
  if (trend <= -1.5) {
    return { id: "falling", label: "Prices falling — wait" };
  }
  if (latest.median >= high - 2) {
    return { id: "hike", label: "Hike starting — fill today" };
  }
  return trend < 0
    ? { id: "falling", label: "Prices falling — wait" }
    : { id: "bottom", label: "Bottom of cycle — fill up" };
}

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function fixtureCycleSeries(options: {
  days: number;
  median: number;
  state: string;
  fuelType: string;
  endDate?: Date;
}): CyclePoint[] {
  const end = options.endDate ?? new Date();
  const seed = hashSeed(`${options.state}|${options.fuelType}|cycle`);
  const amplitude = 11 + (seed % 5);
  const period = 18 + (seed % 7);
  const points: CyclePoint[] = [];

  for (let offset = options.days - 1; offset >= 0; offset -= 1) {
    const date = new Date(end.getTime() - offset * 24 * 60 * 60 * 1000);
    const dayIndex = options.days - 1 - offset;
    const wave = Math.sin(((dayIndex + (seed % period)) / period) * Math.PI * 2);
    const medianPrice = Math.round((options.median + wave * amplitude) * 10) / 10;
    points.push({
      date: date.toISOString().slice(0, 10),
      median: medianPrice,
      min: Math.round((medianPrice - 6.4) * 10) / 10,
      max: Math.round((medianPrice + 8.1) * 10) / 10,
    });
  }

  return points;
}

export function mergeHistoryWithFixture(
  history: CyclePoint[],
  fixture: CyclePoint[],
): CyclePoint[] {
  if (history.length >= 21) return history;
  const byDate = new Map(fixture.map((point) => [point.date, point]));
  for (const point of history) {
    byDate.set(point.date, point);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
