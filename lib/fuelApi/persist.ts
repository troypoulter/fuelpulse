import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "../db";
import { currentPrices, prices, stations, tomorrowPrices } from "../db/schema";
import { chunkArray } from "../chunk";
import { perthDateKey } from "../tomorrow";
import type { FeedPrice, FeedSnapshot, FeedStation } from "./types";
import {
  buildStationFuelReports,
  isCompleteProviderRefresh,
  type StationReportedFuels,
} from "./prune-reports";

export {
  COMPLETE_REFRESH_MIN_RATIO,
  fuelsMissingFromRefresh,
  isCompleteProviderRefresh,
  buildStationFuelReports,
  type StationReportedFuels,
} from "./prune-reports";

const BATCH_SIZE = 200;
export const PRUNE_STATION_BATCH_SIZE = 300;
/** Simple pair deletes per `db.batch()` call (avoids SQLite OR expression depth limits). */
export const PRUNE_PAIR_DELETE_BATCH_SIZE = 25;
const SQL_STATEMENT_BATCH_SIZE = 10;

type StationFuelPair = { stationCode: string; fuelType: string };

type CurrentPriceSnapshot = {
  price: number;
  lastUpdatedUTC: string;
};

async function runStatementBatches(statements: BatchItem<"sqlite">[]) {
  for (const group of chunkArray(statements, SQL_STATEMENT_BATCH_SIZE)) {
    if (group.length === 0) continue;
    if (group.length === 1) {
      await group[0]!;
      continue;
    }
    await db.batch(group as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
}

async function batchDeleteStationFuelPairs(
  pairs: StationFuelPair[],
  table: typeof currentPrices | typeof tomorrowPrices,
): Promise<number> {
  let pruned = 0;
  for (const group of chunkArray(pairs, PRUNE_PAIR_DELETE_BATCH_SIZE)) {
    if (group.length === 0) continue;
    const statements = group.map((row) =>
      db
        .delete(table)
        .where(and(eq(table.stationCode, row.stationCode), eq(table.fuelType, row.fuelType))),
    );
    if (statements.length === 1) {
      const result = await statements[0]!;
      pruned += Number(result.rowsAffected ?? 1);
      continue;
    }
    const results = await db.batch(
      statements as unknown as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]],
    );
    for (const result of results) {
      pruned += Number(result.rowsAffected ?? 1);
    }
  }
  return pruned;
}

export async function countActiveStationsForSource(source: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(stations)
    .where(and(eq(stations.source, source), eq(stations.isActive, true)));
  return Number(row?.count ?? 0);
}

export async function upsertStations(rows: FeedStation[]) {
  const statements = chunkArray(rows, BATCH_SIZE).map((batch) =>
    db
      .insert(stations)
      .values(
        batch.map((station) => ({
          name: station.name,
          address: station.address,
          state: station.state,
          code: station.code,
          brand: station.brand,
          latitude: station.latitude,
          longitude: station.longitude,
          source: station.source,
          externalId: station.externalId,
          isActive: true,
          priceDelayHours: station.priceDelayHours,
          openingHours: station.openingHours ?? null,
          is24Hours: station.is24Hours == null ? null : station.is24Hours ? 1 : 0,
        })),
      )
      .onConflictDoUpdate({
        target: stations.code,
        set: {
          name: sql`excluded.name`,
          address: sql`excluded.address`,
          state: sql`excluded.state`,
          brand: sql`excluded.brand`,
          latitude: sql`excluded.latitude`,
          longitude: sql`excluded.longitude`,
          source: sql`excluded.source`,
          externalId: sql`excluded.externalId`,
          isActive: sql`excluded.isActive`,
          priceDelayHours: sql`excluded.priceDelayHours`,
          openingHours: sql`COALESCE(excluded.openingHours, ${stations.openingHours})`,
          is24Hours: sql`COALESCE(excluded.is24Hours, ${stations.is24Hours})`,
        },
      }),
  );
  await runStatementBatches(statements);
}

async function loadCurrentPriceMap(codes: string[]) {
  const map = new Map<string, CurrentPriceSnapshot>();
  if (codes.length === 0) return map;

  for (const batch of chunkArray([...new Set(codes)], BATCH_SIZE)) {
    const rows = await db
      .select({
        stationCode: currentPrices.stationCode,
        fuelType: currentPrices.fuelType,
        price: currentPrices.price,
        lastUpdatedUTC: currentPrices.lastUpdatedUTC,
      })
      .from(currentPrices)
      .where(inArray(currentPrices.stationCode, batch));
    for (const row of rows) {
      map.set(`${row.stationCode}|${row.fuelType}`, {
        price: row.price,
        lastUpdatedUTC: row.lastUpdatedUTC,
      });
    }
  }
  return map;
}

function priceRowChanged(row: FeedPrice, previous: CurrentPriceSnapshot | undefined): boolean {
  if (!previous) return true;
  return previous.price !== row.price || previous.lastUpdatedUTC !== row.lastUpdatedUTC;
}

export async function persistPriceChanges(rows: FeedPrice[]) {
  const current = await loadCurrentPriceMap(rows.map((row) => row.stationCode));
  const changed: FeedPrice[] = [];
  const currentUpserts: FeedPrice[] = [];

  for (const row of rows) {
    const previous = current.get(`${row.stationCode}|${row.fuelType}`);
    if (priceRowChanged(row, previous)) {
      changed.push(row);
      currentUpserts.push(row);
    }
  }

  const historyStatements = chunkArray(changed, BATCH_SIZE).map((batch) =>
    db
      .insert(prices)
      .values(
        batch.map((price) => ({
          stationCode: price.stationCode,
          fuelType: price.fuelType,
          price: price.price,
          state: price.state,
          lastUpdatedRaw: price.lastUpdatedRaw,
          lastUpdatedUTC: price.lastUpdatedUTC,
        })),
      )
      .onConflictDoNothing(),
  );
  await runStatementBatches(historyStatements);

  const currentStatements = chunkArray(currentUpserts, BATCH_SIZE).map((batch) =>
    db
      .insert(currentPrices)
      .values(
        batch.map((price) => ({
          stationCode: price.stationCode,
          fuelType: price.fuelType,
          price: price.price,
          state: price.state,
          lastUpdatedRaw: price.lastUpdatedRaw,
          lastUpdatedUTC: price.lastUpdatedUTC,
        })),
      )
      .onConflictDoUpdate({
        target: [currentPrices.stationCode, currentPrices.fuelType],
        set: {
          price: sql`excluded.price`,
          state: sql`excluded.state`,
          lastUpdatedRaw: sql`excluded.lastUpdatedRaw`,
          lastUpdatedUTC: sql`excluded.lastUpdatedUTC`,
          updatedAt: sql`CURRENT_TIMESTAMP`,
        },
      }),
  );
  await runStatementBatches(currentStatements);

  return { changed: changed.length, upserted: currentUpserts.length };
}

export async function persistTomorrowPrices(rows: FeedPrice[]) {
  if (rows.length === 0) return { upserted: 0 };

  const statements = chunkArray(rows, BATCH_SIZE).map((batch) =>
    db
      .insert(tomorrowPrices)
      .values(
        batch.map((price) => ({
          stationCode: price.stationCode,
          fuelType: price.fuelType,
          price: price.price,
          state: price.state,
          effectiveDate: price.lastUpdatedRaw,
          lastUpdatedUTC: price.lastUpdatedUTC,
        })),
      )
      .onConflictDoUpdate({
        target: [tomorrowPrices.stationCode, tomorrowPrices.fuelType],
        set: {
          price: sql`excluded.price`,
          state: sql`excluded.state`,
          effectiveDate: sql`excluded.effectiveDate`,
          lastUpdatedUTC: sql`excluded.lastUpdatedUTC`,
          updatedAt: sql`CURRENT_TIMESTAMP`,
        },
      }),
  );
  await runStatementBatches(statements);

  return { upserted: rows.length };
}

export async function pruneExpiredTomorrowPrices(
  state = "WA",
  now = new Date(),
): Promise<{ pruned: number }> {
  const today = perthDateKey(now);
  const result = await db
    .delete(tomorrowPrices)
    .where(and(eq(tomorrowPrices.state, state), lt(tomorrowPrices.effectiveDate, today)));
  return { pruned: Number(result.rowsAffected ?? 0) };
}

export async function pruneWithdrawnTomorrowPrices(
  state: string,
  rows: FeedPrice[],
): Promise<{ pruned: number }> {
  const keep = new Set(rows.map((row) => `${row.stationCode}|${row.fuelType}`));
  const existing = await db
    .select({
      stationCode: tomorrowPrices.stationCode,
      fuelType: tomorrowPrices.fuelType,
    })
    .from(tomorrowPrices)
    .where(eq(tomorrowPrices.state, state));

  const toDelete = existing.filter((row) => !keep.has(`${row.stationCode}|${row.fuelType}`));

  const pruned = await batchDeleteStationFuelPairs(toDelete, tomorrowPrices);
  return { pruned };
}

export async function persistFeed(snapshot: FeedSnapshot) {
  await upsertStations(snapshot.stations);
  const priceResult = await persistPriceChanges(snapshot.prices);
  const tomorrowRows = snapshot.tomorrowPrices ?? [];
  const tomorrowResult = await persistTomorrowPrices(tomorrowRows);
  if (snapshot.source === "wa_fuelwatch") {
    await pruneExpiredTomorrowPrices("WA");
    if (tomorrowRows.length > 0) {
      await pruneWithdrawnTomorrowPrices("WA", tomorrowRows);
    }
  }
  return {
    stations: snapshot.stations.length,
    prices: snapshot.prices.length,
    changedPrices: priceResult.changed,
    tomorrowPrices: tomorrowResult.upserted,
  };
}

export async function deactivateMissingStations(
  source: string,
  fetchedStations: Array<{ code: string; state: string }>,
  minCount: number,
) {
  if (fetchedStations.length < minCount) {
    return { skipped: true, deactivated: 0, fetched: fetchedStations.length };
  }

  const fetchedCountByState = new Map<string, number>();
  for (const station of fetchedStations) {
    const state = station.state.trim().toUpperCase();
    if (!state) continue;
    fetchedCountByState.set(state, (fetchedCountByState.get(state) ?? 0) + 1);
  }

  const existing = await db
    .select({ code: stations.code, state: stations.state })
    .from(stations)
    .where(and(eq(stations.source, source), eq(stations.isActive, true)));

  const active = new Set(fetchedStations.map((station) => station.code));
  const missing = existing
    .filter((row) => {
      const state = (row.state ?? "").trim().toUpperCase();
      if (state && (fetchedCountByState.get(state) ?? 0) === 0) {
        return false;
      }
      return !active.has(row.code);
    })
    .map((row) => row.code);

  const statements = chunkArray(missing, BATCH_SIZE).map((batch) =>
    db.update(stations).set({ isActive: false }).where(inArray(stations.code, batch)),
  );
  await runStatementBatches(statements);

  return { skipped: false, deactivated: missing.length, fetched: fetchedStations.length };
}

export async function pruneUnreportedFuelsForReports(
  reports: StationReportedFuels[],
): Promise<{ pruned: number }> {
  if (reports.length === 0) return { pruned: 0 };

  const reportedByCode = new Map(
    reports.map((report) => [report.stationCode, new Set(report.fuels)]),
  );
  const stationCodes = reports.map((report) => report.stationCode);

  let pruned = 0;
  for (const codeBatch of chunkArray(stationCodes, PRUNE_STATION_BATCH_SIZE)) {
    const existing = await db
      .select({
        stationCode: currentPrices.stationCode,
        fuelType: currentPrices.fuelType,
      })
      .from(currentPrices)
      .where(inArray(currentPrices.stationCode, codeBatch));

    const toDelete: Array<{ stationCode: string; fuelType: string }> = [];
    for (const row of existing) {
      const reported = reportedByCode.get(row.stationCode);
      if (!reported || reported.has(row.fuelType)) continue;
      toDelete.push({ stationCode: row.stationCode, fuelType: row.fuelType });
    }

    pruned += await batchDeleteStationFuelPairs(toDelete, currentPrices);
  }

  return { pruned };
}

export async function pruneUnreportedFuels(snapshot: FeedSnapshot) {
  return pruneUnreportedFuelsForReports(buildStationFuelReports(snapshot));
}

export async function maybePruneRemovedFuels(
  snapshot: FeedSnapshot,
  existingActiveStationCount: number,
) {
  if (
    !isCompleteProviderRefresh({
      fetchedStationCount: snapshot.stations.length,
      existingActiveStationCount,
    })
  ) {
    return {
      skipped: true,
      pruned: 0,
      fetched: snapshot.stations.length,
      existing: existingActiveStationCount,
    };
  }

  const result = await pruneUnreportedFuels(snapshot);
  return {
    skipped: false,
    ...result,
    fetched: snapshot.stations.length,
    existing: existingActiveStationCount,
  };
}
