import { createHash } from "node:crypto";
import {
  cycleFillVerdict,
  priceVerdict,
  summariseHistory,
  type PriceVerdict,
} from "./verdict";
import {
  filterRepresentativeHistory,
  readDailyHistory,
  resolveTrendsRegion,
  TrendsBadRequestError,
  type DailyHistoryPoint,
} from "./history";
import type { PriceRegion } from "./regions";
import type { AuState } from "./states";

export type TrendsPayload = {
  state: AuState;
  region: string;
  regionLabel: string;
  fuelType: string;
  days: number;
  series: DailyHistoryPoint[];
  stats: { low: number; average: number; high: number } | null;
  verdict: PriceVerdict | null;
  cycle: { label: string; detail: string };
  fallback: boolean;
  source: "history" | "empty";
  updatedAt: string;
};

const memoryCache = new Map<string, { expiresAt: number; payload: TrendsPayload; etag: string }>();
const CACHE_MS = 5 * 60 * 1000;

export const TRENDS_NO_STORE = "no-store";

function hashPayload(payload: string): string {
  return `"${createHash("sha1").update(payload).digest("hex")}"`;
}

export function resetTrendsCache(): void {
  memoryCache.clear();
}

export function trendsUnavailableResponse(): Response {
  return new Response(JSON.stringify({ error: "Price trends unavailable" }), {
    status: 503,
    headers: {
      "Cache-Control": TRENDS_NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

export function trendsBadRequestResponse(message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 400,
    headers: {
      "Cache-Control": TRENDS_NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

export { TrendsBadRequestError };

export async function getPriceTrends(options: {
  state?: AuState | null;
  fuelType: string;
  days: number;
  region?: string | null;
  lat?: number | null;
  lng?: number | null;
}): Promise<{ payload: TrendsPayload; etag: string }> {
  const days = options.days === 30 ? 30 : 90;
  const region = resolveTrendsRegion({
    region: options.region,
    lat: options.lat,
    lng: options.lng,
    state: options.state,
  });
  const cacheKey = `${region.key}|${options.fuelType}|${days}`;
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { payload: cached.payload, etag: cached.etag };
  }

  const history = await readDailyHistory({
    region,
    fuelType: options.fuelType,
    days,
  });
  const series = filterRepresentativeHistory(history.series);
  const resolved: PriceRegion = history.region;
  const fallback = history.fallback;

  const statsRaw = summariseHistory(series);
  const stats = statsRaw
    ? {
        low: Math.round(statsRaw.low * 10) / 10,
        average: Math.round(statsRaw.average * 10) / 10,
        high: Math.round(statsRaw.high * 10) / 10,
      }
    : null;
  const comparePrice = statsRaw?.latestMedian ?? null;
  const verdict =
    statsRaw && comparePrice != null
      ? priceVerdict({
          price: comparePrice,
          stats: statsRaw,
          regionLabel: resolved.label,
          days,
          series,
          fuelType: options.fuelType,
        })
      : null;

  const payload: TrendsPayload = {
    state: resolved.state,
    region: resolved.key,
    regionLabel: resolved.label,
    fuelType: options.fuelType,
    days,
    series,
    stats,
    verdict,
    cycle: cycleFillVerdict(statsRaw, resolved.label, {
      series,
      fuelType: options.fuelType,
      price: comparePrice,
    }),
    fallback,
    source: series.length ? "history" : "empty",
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
