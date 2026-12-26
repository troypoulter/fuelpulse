import { createHash } from "node:crypto";
import { and, eq, gte } from "drizzle-orm";
import { db } from "./db";
import { currentPrices, prices } from "./db/schema";
import {
  cycleVerdict,
  detectHikeWatch,
  fixtureCycleSeries,
  mergeHistoryWithFixture,
  type CyclePoint,
  type CycleVerdict,
  type HikeWatch,
} from "./cycle";
import { median } from "./search-local";
import type { AuState } from "./states";

export type TrendsPayload = {
  state: AuState;
  fuelType: string;
  days: number;
  series: CyclePoint[];
  verdict: CycleVerdict;
  hike: HikeWatch;
  source: "history" | "fixture" | "mixed";
  updatedAt: string;
};

const memoryCache = new Map<string, { expiresAt: number; payload: TrendsPayload; etag: string }>();
const CACHE_MS = 5 * 60 * 1000;

function hashPayload(payload: string): string {
  return `"${createHash("sha1").update(payload).digest("hex")}"`;
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

export async function getPriceTrends(options: {
  state: AuState;
  fuelType: string;
  days: number;
}): Promise<{ payload: TrendsPayload; etag: string }> {
  const days = options.days === 90 ? 90 : 30;
  const cacheKey = `${options.state}|${options.fuelType}|${days}`;
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { payload: cached.payload, etag: cached.etag };
  }

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  let historyRows: Array<{ price: number; lastUpdatedUTC: string; stationCode: string }> = [];
  let currentRows: Array<{ price: number; stationCode: string }> = [];

  try {
    historyRows = await db
      .select({
        price: prices.price,
        lastUpdatedUTC: prices.lastUpdatedUTC,
        stationCode: prices.stationCode,
      })
      .from(prices)
      .where(
        and(
          eq(prices.state, options.state),
          eq(prices.fuelType, options.fuelType),
          gte(prices.lastUpdatedUTC, since),
        ),
      );

    currentRows = await db
      .select({
        price: currentPrices.price,
        stationCode: currentPrices.stationCode,
      })
      .from(currentPrices)
      .where(
        and(eq(currentPrices.state, options.state), eq(currentPrices.fuelType, options.fuelType)),
      );
  } catch {
    historyRows = [];
    currentRows = [];
  }

  const byDay = new Map<string, number[]>();
  const latestByStationDay = new Map<string, { price: number; day: string }>();
  for (const row of historyRows) {
    const day = dayKey(row.lastUpdatedUTC);
    const key = `${row.stationCode}|${day}`;
    const existing = latestByStationDay.get(key);
    if (!existing || row.lastUpdatedUTC >= existing.day) {
      latestByStationDay.set(key, { price: row.price, day: row.lastUpdatedUTC });
    }
  }
  for (const [key, row] of latestByStationDay) {
    const day = key.split("|")[1] ?? "";
    const list = byDay.get(day) ?? [];
    list.push(row.price);
    byDay.set(day, list);
  }

  const history: CyclePoint[] = [...byDay.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, values]) => ({
      date,
      median: Math.round(median(values) * 10) / 10,
      min: Math.min(...values),
      max: Math.max(...values),
    }));

  const currentMedian =
    currentRows.length > 0
      ? median(currentRows.map((row) => row.price))
      : (history[history.length - 1]?.median ?? 180);

  const fixture = fixtureCycleSeries({
    days,
    median: currentMedian,
    state: options.state,
    fuelType: options.fuelType,
  });
  const series = mergeHistoryWithFixture(history, fixture).slice(-days);
  const source =
    history.length >= 21 ? "history" : history.length > 0 ? "mixed" : "fixture";

  const previousByStation = new Map<string, number>();
  const daysSorted = [...byDay.keys()].sort();
  const previousDay = daysSorted.length >= 2 ? daysSorted[daysSorted.length - 2] : daysSorted[0];
  if (previousDay) {
    for (const row of historyRows) {
      if (dayKey(row.lastUpdatedUTC) === previousDay) {
        previousByStation.set(row.stationCode, row.price);
      }
    }
  }

  const pairedCurrent: number[] = [];
  const pairedPrevious: number[] = [];
  for (const row of currentRows) {
    const previous = previousByStation.get(row.stationCode);
    if (previous === undefined) continue;
    pairedCurrent.push(row.price);
    pairedPrevious.push(previous);
  }

  const hike = detectHikeWatch(
    pairedCurrent.length ? pairedCurrent : currentRows.map((row) => row.price),
    pairedPrevious.length ? pairedPrevious : currentRows.map((row) => row.price),
  );
  const verdict = cycleVerdict(series, hike);
  const payload: TrendsPayload = {
    state: options.state,
    fuelType: options.fuelType,
    days,
    series,
    verdict,
    hike,
    source,
    updatedAt: new Date().toISOString(),
  };
  const etag = hashPayload(JSON.stringify({ ...payload, updatedAt: "" }));
  memoryCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_MS,
    payload,
    etag,
  });
  return { payload, etag };
}
