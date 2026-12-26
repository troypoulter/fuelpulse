import { and, eq, gte, inArray } from "drizzle-orm";
import { db } from "./db";
import {
  currentPrices,
  priceHistoryDaily,
  prices,
  stations,
} from "./db/schema";
import {
  CAPITAL_REGIONS,
  classifyRegion,
  fallbackRegionKeys,
  regionByKey,
  stateRegion,
  SWITCHER_REGIONS,
  type PriceRegion,
  type RegionKey,
} from "./regions";
import { filterRepresentativeHistory } from "./history-quality";
import { medianOfSorted, percentileOfSorted } from "./search-local";
import type { AuState } from "./states";
import { AU_STATES } from "./states";
import {
  isFuelPriceType,
  isFreshTimestamp,
  isPositiveFuelPrice,
} from "./price-freshness";
import { withTransientRetry } from "./retry";

export {
  filterRepresentativeHistory,
  MIN_REPRESENTATIVE_HISTORY_DAYS,
  representativeStationFloor,
} from "./history-quality";

export type DailyHistoryPoint = {
  date: string;
  min: number;
  p10: number;
  median: number;
  p90: number;
  max: number;
  stationCount: number;
};

const FUEL_TYPES = ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"] as const;
const HISTORY_DAYS = 90;
const MIN_REGION_STATIONS = 8;

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function addDays(day: string, delta: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function todayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function summarise(values: number[]): Omit<DailyHistoryPoint, "date"> | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    min: round1(sorted[0] ?? 0),
    p10: round1(percentileOfSorted(sorted, 0.1)),
    median: round1(medianOfSorted(sorted)),
    p90: round1(percentileOfSorted(sorted, 0.9)),
    max: round1(sorted[sorted.length - 1] ?? 0),
    stationCount: sorted.length,
  };
}

function regionsForState(state: AuState): PriceRegion[] {
  const regions = SWITCHER_REGIONS.filter((region) => region.state === state);
  regions.push(stateRegion(state));
  return regions;
}

export async function rebuildPriceHistory(options?: {
  states?: AuState[];
  days?: number;
}): Promise<{ rows: number }> {
  return withTransientRetry(() => rebuildPriceHistoryOnce(options));
}

async function rebuildPriceHistoryOnce(options?: {
  states?: AuState[];
  days?: number;
}): Promise<{ rows: number }> {
  const days = options?.days ?? HISTORY_DAYS;
  const states = options?.states ?? [...AU_STATES];
  const endDay = todayKey();
  const startDay = addDays(endDay, -(days - 1));
  const since = `${startDay}T00:00:00.000Z`;

  const stationRows = await db
    .select({
      code: stations.code,
      state: stations.state,
      latitude: stations.latitude,
      longitude: stations.longitude,
    })
    .from(stations)
    .where(and(eq(stations.isActive, true), inArray(stations.state, states)));

  const historyRows = await db
    .select({
      stationCode: prices.stationCode,
      fuelType: prices.fuelType,
      price: prices.price,
      lastUpdatedUTC: prices.lastUpdatedUTC,
      state: prices.state,
    })
    .from(prices)
    .where(and(inArray(prices.state, states), gte(prices.lastUpdatedUTC, since)));

  const currentRows = await db
    .select({
      stationCode: currentPrices.stationCode,
      fuelType: currentPrices.fuelType,
      price: currentPrices.price,
      lastUpdatedUTC: currentPrices.lastUpdatedUTC,
      state: currentPrices.state,
    })
    .from(currentPrices)
    .where(inArray(currentPrices.state, states));

  const seriesByStationFuel = new Map<string, Array<{ day: string; price: number }>>();

  const pushPrice = (
    stationCode: string,
    fuelType: string,
    price: number,
    stamp: string,
    options?: { requireFresh?: boolean },
  ) => {
    if (!isFuelPriceType(fuelType) || !isPositiveFuelPrice(price)) return;
    if (options?.requireFresh && !isFreshTimestamp(stamp)) return;
    const key = `${stationCode}|${fuelType}`;
    const list = seriesByStationFuel.get(key) ?? [];
    list.push({ day: dayKey(stamp), price });
    seriesByStationFuel.set(key, list);
  };

  for (const row of historyRows) {
    pushPrice(row.stationCode, row.fuelType, row.price, row.lastUpdatedUTC);
  }
  for (const row of currentRows) {
    pushPrice(row.stationCode, row.fuelType, row.price, row.lastUpdatedUTC, {
      requireFresh: true,
    });
  }
  for (const list of seriesByStationFuel.values()) {
    list.sort((a, b) => a.day.localeCompare(b.day));
  }

  const daysList: string[] = [];
  for (let day = startDay; day <= endDay; day = addDays(day, 1)) {
    daysList.push(day);
  }

  const buckets = new Map<string, number[]>();
  for (const station of stationRows) {
    const region = classifyRegion(station.latitude, station.longitude, station.state);
    const regionKeys = new Set<RegionKey>([
      region.key,
      stateRegion(region.state).key,
    ]);
    for (const fuelType of FUEL_TYPES) {
      const observations = seriesByStationFuel.get(`${station.code}|${fuelType}`);
      if (!observations?.length) continue;
      let cursor = 0;
      let lastPrice: number | undefined;
      for (const day of daysList) {
        while (cursor < observations.length && (observations[cursor]?.day ?? "") <= day) {
          lastPrice = observations[cursor]?.price;
          cursor += 1;
        }
        if (lastPrice === undefined) continue;
        for (const regionKey of regionKeys) {
          const bucketKey = `${regionKey}|${fuelType}|${day}`;
          const list = buckets.get(bucketKey) ?? [];
          list.push(lastPrice);
          buckets.set(bucketKey, list);
        }
      }
    }
  }

  const updatedAt = new Date().toISOString();
  const rows: Array<{
    regionKey: string;
    fuelType: string;
    day: string;
    min: number;
    p10: number;
    median: number;
    p90: number;
    stationCount: number;
    updatedAt: string;
  }> = [];
  for (const [bucketKey, values] of buckets) {
    const [regionKey, fuelType, day] = bucketKey.split("|");
    const stats = summarise(values);
    if (!regionKey || !fuelType || !day || !stats) continue;
    rows.push({
      regionKey,
      fuelType,
      day,
      min: stats.min,
      p10: stats.p10,
      median: stats.median,
      p90: stats.p90,
      stationCount: stats.stationCount,
      updatedAt,
    });
  }

  const regions = states.flatMap(regionsForState);
  const chunkSize = 200;
  await db.transaction(async (tx) => {
    for (const region of regions) {
      await tx
        .delete(priceHistoryDaily)
        .where(
          and(
            eq(priceHistoryDaily.regionKey, region.key),
            gte(priceHistoryDaily.day, startDay),
          ),
        );
    }

    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      if (chunk.length === 0) continue;
      await tx.insert(priceHistoryDaily).values(chunk);
    }
  });

  return { rows: rows.length };
}

export async function ensurePriceHistory(): Promise<void> {
  const [row] = await db
    .select({ day: priceHistoryDaily.day })
    .from(priceHistoryDaily)
    .limit(1);
  if (row) return;
  await rebuildPriceHistory();
}

export async function readDailyHistory(options: {
  region: PriceRegion;
  fuelType: string;
  days: number;
}): Promise<{ region: PriceRegion; series: DailyHistoryPoint[]; fallback: boolean }> {
  await ensurePriceHistory();
  const days = options.days === 30 ? 30 : 90;
  const startDay = addDays(todayKey(), -(days - 1));

  for (const key of fallbackRegionKeys(options.region)) {
    const region = regionByKey(key) ?? options.region;
    const rows = await db
      .select()
      .from(priceHistoryDaily)
      .where(
        and(
          eq(priceHistoryDaily.regionKey, key),
          eq(priceHistoryDaily.fuelType, options.fuelType),
          gte(priceHistoryDaily.day, startDay),
        ),
      );
    const series = filterRepresentativeHistory(
      rows
        .map((row) => ({
          date: row.day,
          min: row.min,
          p10: row.p10,
          median: row.median,
          p90: row.p90,
          max: row.p90,
          stationCount: row.stationCount,
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    );
    const latestCount = series[series.length - 1]?.stationCount ?? 0;
    if (series.length > 0 && (latestCount >= MIN_REGION_STATIONS || key !== options.region.key)) {
      return {
        region,
        series: series.map((point) => ({
          ...point,
          max: Math.max(point.p90, point.median),
        })),
        fallback: key !== options.region.key,
      };
    }
  }

  return { region: options.region, series: [], fallback: false };
}

export function resolveRequestRegion(options: {
  region?: string | null;
  lat?: number | null;
  lng?: number | null;
  state?: AuState | null;
}): PriceRegion {
  const named = regionByKey(options.region);
  if (named) return named;
  if (options.lat != null && options.lng != null) {
    return classifyRegion(options.lat, options.lng, options.state);
  }
  if (options.state) {
    const capital = CAPITAL_REGIONS.find((region) => region.state === options.state);
    return capital ?? stateRegion(options.state);
  }
  return CAPITAL_REGIONS[0]!;
}

export async function listHistoryRegionKeys(fuelType: string): Promise<string[]> {
  await ensurePriceHistory();
  const startDay = addDays(todayKey(), -(HISTORY_DAYS - 1));
  const rows = await db
    .select({
      regionKey: priceHistoryDaily.regionKey,
      stationCount: priceHistoryDaily.stationCount,
      day: priceHistoryDaily.day,
    })
    .from(priceHistoryDaily)
    .where(
      and(
        eq(priceHistoryDaily.fuelType, fuelType),
        gte(priceHistoryDaily.day, startDay),
      ),
    );

  const latestByRegion = new Map<string, { day: string; stationCount: number }>();
  for (const row of rows) {
    const current = latestByRegion.get(row.regionKey);
    if (!current || row.day > current.day) {
      latestByRegion.set(row.regionKey, {
        day: row.day,
        stationCount: row.stationCount,
      });
    }
  }

  return [...latestByRegion.entries()]
    .filter(([, latest]) => latest.stationCount >= MIN_REGION_STATIONS)
    .map(([regionKey]) => regionKey)
    .sort();
}
