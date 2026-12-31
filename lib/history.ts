import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { client, db } from "./db";
import { captureException } from "./sentry";
import { chunkArray } from "./chunk";
import { currentPrices, priceHistoryDaily, prices, stations } from "./db/schema";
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
import { isFuelPriceType, isFreshTimestamp, isPositiveFuelPrice } from "./price-freshness";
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
export const HISTORY_DAYS = 90;
export const HISTORY_INCREMENTAL_DAYS = 3;
const MIN_REGION_STATIONS = 8;
const HISTORY_CHUNK_SIZE = 200;
const SEED_STATION_CHUNK_SIZE = 200;

type HistoryPriceRow = {
  stationCode: string;
  fuelType: string;
  price: number;
  lastUpdatedUTC: string;
  state: string | null;
};

export type HistoryRebuildMode = "full" | "incremental";

export type HistoryRebuildResult = {
  rows: number;
  mode: HistoryRebuildMode;
};

type DailyHistoryRow = {
  regionKey: string;
  fuelType: string;
  day: string;
  min: number;
  p10: number;
  median: number;
  p90: number;
  stationCount: number;
  updatedAt: string;
};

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

export function historyWriteStartDay(options: {
  endDay: string;
  days: number;
  mode: HistoryRebuildMode;
}): string {
  const windowDays =
    options.mode === "incremental"
      ? Math.min(options.days, HISTORY_INCREMENTAL_DAYS)
      : options.days;
  return addDays(options.endDay, -(windowDays - 1));
}

async function storedHistoryExists(states: AuState[]): Promise<boolean> {
  const regionKeys = states.flatMap(regionsForState).map((region) => region.key);
  if (regionKeys.length === 0) return false;
  const [row] = await db
    .select({ day: priceHistoryDaily.day })
    .from(priceHistoryDaily)
    .where(inArray(priceHistoryDaily.regionKey, regionKeys))
    .limit(1);
  return Boolean(row);
}

async function loadCarryForwardPrices(
  currentRows: HistoryPriceRow[],
  beforeIso: string,
): Promise<HistoryPriceRow[]> {
  const seeds: HistoryPriceRow[] = [];
  const changedKeys = new Set<string>();

  for (const row of currentRows) {
    if (row.lastUpdatedUTC < beforeIso) {
      seeds.push(row);
    } else {
      changedKeys.add(`${row.stationCode}|${row.fuelType}`);
    }
  }

  const previousSql = `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
    FROM prices
    WHERE stationCode = ? AND fuelType = ? AND lastUpdatedUTC < ?
    ORDER BY lastUpdatedUTC DESC
    LIMIT 1`;

  for (const chunk of chunkArray([...changedKeys], SEED_STATION_CHUNK_SIZE)) {
    const results = await client.batch(
      chunk.map((key) => {
        const [stationCode, fuelType] = key.split("|");
        return {
          sql: previousSql,
          args: [stationCode ?? "", fuelType ?? "", beforeIso],
        };
      }),
      "read",
    );
    for (const result of results) {
      const row = result.rows[0];
      if (!row) continue;
      seeds.push({
        stationCode: String(row.stationCode),
        fuelType: String(row.fuelType),
        price: Number(row.price),
        lastUpdatedUTC: String(row.lastUpdatedUTC),
        state: row.state == null ? null : String(row.state),
      });
    }
  }

  return seeds;
}

async function upsertDailyHistoryRows(rows: DailyHistoryRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += HISTORY_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + HISTORY_CHUNK_SIZE);
    if (chunk.length === 0) continue;
    await db
      .insert(priceHistoryDaily)
      .values(chunk)
      .onConflictDoUpdate({
        target: [priceHistoryDaily.regionKey, priceHistoryDaily.fuelType, priceHistoryDaily.day],
        set: {
          min: sql`excluded.min`,
          p10: sql`excluded.p10`,
          median: sql`excluded.median`,
          p90: sql`excluded.p90`,
          stationCount: sql`excluded.stationCount`,
          updatedAt: sql`excluded.updatedAt`,
        },
      });
  }
}

export async function rebuildPriceHistory(options?: {
  states?: AuState[];
  days?: number;
  full?: boolean;
}): Promise<HistoryRebuildResult> {
  try {
    return await withTransientRetry(() => rebuildPriceHistoryOnce(options));
  } catch (error) {
    await captureException(error);
    throw error;
  }
}

async function rebuildPriceHistoryOnce(options?: {
  states?: AuState[];
  days?: number;
  full?: boolean;
}): Promise<HistoryRebuildResult> {
  const days = options?.days ?? HISTORY_DAYS;
  const states = options?.states ?? [...AU_STATES];
  const endDay = todayKey();
  const lookbackStartDay = addDays(endDay, -(days - 1));
  const mode: HistoryRebuildMode =
    options?.full === true || !(await storedHistoryExists(states)) ? "full" : "incremental";
  const writeStartDay = historyWriteStartDay({ endDay, days, mode });
  const startDay = mode === "incremental" ? writeStartDay : lookbackStartDay;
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

  const seedRows = mode === "incremental" ? await loadCarryForwardPrices(currentRows, since) : [];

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

  for (const row of seedRows) {
    pushPrice(row.stationCode, row.fuelType, row.price, row.lastUpdatedUTC);
  }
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
    const regionKeys = new Set<RegionKey>([region.key, stateRegion(region.state).key]);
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
  const rows: DailyHistoryRow[] = [];
  for (const [bucketKey, values] of buckets) {
    const [regionKey, fuelType, day] = bucketKey.split("|");
    const stats = summarise(values);
    if (!regionKey || !fuelType || !day || !stats) continue;
    if (day < writeStartDay) continue;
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
  if (mode === "full") {
    await db.transaction(async (tx) => {
      for (const region of regions) {
        await tx
          .delete(priceHistoryDaily)
          .where(
            and(
              eq(priceHistoryDaily.regionKey, region.key),
              gte(priceHistoryDaily.day, lookbackStartDay),
            ),
          );
      }
    });
  } else {
    for (const region of regions) {
      await db
        .delete(priceHistoryDaily)
        .where(
          and(
            eq(priceHistoryDaily.regionKey, region.key),
            gte(priceHistoryDaily.day, writeStartDay),
          ),
        );
    }
  }

  await upsertDailyHistoryRows(rows);

  const pruneBefore = addDays(endDay, -(HISTORY_DAYS - 1));
  for (const region of regions) {
    await db
      .delete(priceHistoryDaily)
      .where(
        and(eq(priceHistoryDaily.regionKey, region.key), lt(priceHistoryDaily.day, pruneBefore)),
      );
  }

  return { rows: rows.length, mode };
}

export async function ensurePriceHistory(): Promise<void> {
  const [row] = await db.select({ day: priceHistoryDaily.day }).from(priceHistoryDaily).limit(1);
  if (row) return;
  await rebuildPriceHistory();
}

export class TrendsBadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrendsBadRequestError";
  }
}

export function resolveTrendsRegion(options: {
  region?: string | null;
  lat?: number | null;
  lng?: number | null;
  state?: AuState | null;
}): PriceRegion {
  const explicit = options.region?.trim();
  if (explicit) {
    const named = regionByKey(explicit);
    if (!named) {
      throw new TrendsBadRequestError(`Unknown region: ${explicit}`);
    }
    return named;
  }
  return resolveRequestRegion(options);
}

export async function readDailyHistory(
  options: {
    region: PriceRegion;
    fuelType: string;
    days: number;
  },
  database: typeof db = db,
): Promise<{ region: PriceRegion; series: DailyHistoryPoint[]; fallback: boolean }> {
  const days = options.days === 30 ? 30 : 90;
  const startDay = addDays(todayKey(), -(days - 1));

  for (const key of fallbackRegionKeys(options.region)) {
    const region = regionByKey(key) ?? options.region;
    const rows = await database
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

export async function listHistoryRegionKeys(
  fuelType: string,
  database: typeof db = db,
): Promise<string[]> {
  const startDay = addDays(todayKey(), -(HISTORY_DAYS - 1));
  const rows = await database
    .select({
      regionKey: priceHistoryDaily.regionKey,
      stationCount: priceHistoryDaily.stationCount,
      day: priceHistoryDaily.day,
    })
    .from(priceHistoryDaily)
    .where(and(eq(priceHistoryDaily.fuelType, fuelType), gte(priceHistoryDaily.day, startDay)));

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

  return [...latestByRegion.keys()].sort();
}
