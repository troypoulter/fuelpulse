import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "./db";
import { currentPrices, snapshotCache, stations, tomorrowPrices } from "./db/schema";
import { AU_STATES, SNAPSHOT_STATES, type AuState, isAuState } from "./states";
import { sanitizeSnapshotStations } from "./price-freshness";
import { isActiveWaTomorrowDate } from "./tomorrow";
import { compactHoursForSnapshot } from "./hours";
import { PUBLIC_READ_CACHE_CONTROL, readLastGood, writeLastGood } from "./last-good-cache";
import { readCommittedSnapshotRow } from "./fallback-db";

export const SNAPSHOT_CACHE_CONTROL = PUBLIC_READ_CACHE_CONTROL;
export const SNAPSHOT_NO_STORE = "no-store";

export type SnapshotStation = {
  id: number;
  code: string;
  name: string;
  brand: string;
  address: string;
  state: string;
  lat: number;
  lng: number;
  delay: number;
  prices: Record<string, number>;
  updated: Record<string, string>;
  hours?: string;
  h24?: 1;
  tomorrow?: Record<string, number>;
};

export type StateSnapshot = {
  state: AuState;
  etag: string;
  stationCount: number;
  updatedAt: string;
  stations: SnapshotStation[];
};

export type SnapshotManifestState = {
  state: AuState;
  stationCount: number;
  etag: string;
  updatedAt: string;
};

export type SnapshotManifest = {
  stationCount: number;
  updatedAt: string;
  states: SnapshotManifestState[];
};

const memoryCount = {
  value: null as number | null,
  expiresAt: 0,
};

function hashPayload(payload: string): string {
  return `"${createHash("sha1").update(payload).digest("hex")}"`;
}

function compactStation(row: {
  id: number;
  code: string;
  name: string;
  brand: string;
  address: string;
  state: string | null;
  latitude: number;
  longitude: number;
  priceDelayHours: number;
  openingHours?: string | null;
  is24Hours?: number | boolean | null;
}): SnapshotStation {
  const station: SnapshotStation = {
    id: row.id,
    code: row.code,
    name: row.name,
    brand: row.brand,
    address: row.address,
    state: row.state ?? "NSW",
    lat: row.latitude,
    lng: row.longitude,
    delay: row.priceDelayHours,
    prices: {},
    updated: {},
  };
  const compactHours = compactHoursForSnapshot(row.openingHours);
  if (compactHours) station.hours = compactHours;
  if (row.is24Hours) station.h24 = 1;
  return station;
}

export function compactSnapshotStationHours(stationsPayload: SnapshotStation[]): SnapshotStation[] {
  return stationsPayload.map((station) => {
    if (!station.hours) return station;
    const hours = compactHoursForSnapshot(station.hours);
    return hours && hours !== station.hours ? { ...station, hours } : station;
  });
}

export async function buildStateSnapshot(state: AuState): Promise<StateSnapshot> {
  const stationRows = await db
    .select()
    .from(stations)
    .where(and(eq(stations.state, state), eq(stations.isActive, true)));

  const priceRows = await db.select().from(currentPrices).where(eq(currentPrices.state, state));

  const tomorrowRows = await db
    .select()
    .from(tomorrowPrices)
    .where(eq(tomorrowPrices.state, state));

  const byCode = new Map(stationRows.map((row) => [row.code, compactStation(row)]));
  for (const price of priceRows) {
    const station = byCode.get(price.stationCode);
    if (!station) continue;
    station.prices[price.fuelType] = price.price;
    station.updated[price.fuelType] = price.lastUpdatedUTC;
  }
  for (const price of tomorrowRows) {
    if (state === "WA" && !isActiveWaTomorrowDate(price.effectiveDate)) continue;
    const station = byCode.get(price.stationCode);
    if (!station) continue;
    station.tomorrow = station.tomorrow ?? {};
    station.tomorrow[price.fuelType] = price.price;
  }

  const stationsPayload = compactSnapshotStationHours(
    sanitizeSnapshotStations([...byCode.values()]),
  );
  const updatedAt = new Date().toISOString();
  const body = {
    state,
    stationCount: stationsPayload.length,
    updatedAt,
    stations: stationsPayload,
  };
  const payloadJson = JSON.stringify(body);
  const etag = hashPayload(payloadJson);

  if (stationsPayload.length === 0) {
    const previous = await readLastGood(`snapshot:${state}`);
    if (previous) {
      const payload = JSON.parse(previous.payloadJson) as Omit<StateSnapshot, "etag">;
      return { ...payload, etag: previous.etag };
    }
  } else {
    try {
      await db
        .insert(snapshotCache)
        .values({
          key: state,
          etag,
          stationCount: stationsPayload.length,
          payloadJson,
          updatedAt,
        })
        .onConflictDoUpdate({
          target: snapshotCache.key,
          set: {
            etag,
            stationCount: stationsPayload.length,
            payloadJson,
            updatedAt,
          },
        });
    } catch (error) {
      console.error(`Snapshot cache write failed for ${state}`, error);
    }
    await writeLastGood({
      key: `snapshot:${state}`,
      etag,
      stationCount: stationsPayload.length,
      payloadJson,
      updatedAt,
    });
  }

  return { ...body, etag };
}

function snapshotFromLastGood(entry: { payloadJson: string; etag: string }): StateSnapshot {
  const payload = JSON.parse(entry.payloadJson) as Omit<StateSnapshot, "etag">;
  return { ...payload, etag: entry.etag };
}

export async function getStateSnapshot(state: AuState): Promise<StateSnapshot> {
  try {
    const [cached] = await db
      .select()
      .from(snapshotCache)
      .where(eq(snapshotCache.key, state))
      .limit(1);

    if (cached && cached.stationCount > 0) {
      const snapshot = snapshotFromLastGood(cached);
      await writeLastGood({
        key: `snapshot:${state}`,
        etag: cached.etag,
        stationCount: cached.stationCount,
        payloadJson: cached.payloadJson,
        updatedAt: cached.updatedAt,
      });
      return snapshot;
    }

    if (cached && cached.stationCount === 0) {
      const previous = await readLastGood(`snapshot:${state}`);
      if (previous) return snapshotFromLastGood(previous);
    }

    return await buildStateSnapshot(state);
  } catch (error) {
    const previous = await readLastGood(`snapshot:${state}`);
    if (previous) return snapshotFromLastGood(previous);
    const committed = await readCommittedSnapshotRow(state);
    if (committed) {
      await writeLastGood({
        key: `snapshot:${state}`,
        etag: committed.etag,
        stationCount: committed.stationCount,
        payloadJson: committed.payloadJson,
        updatedAt: committed.updatedAt,
      });
      return snapshotFromLastGood(committed);
    }
    throw error;
  }
}

async function writeManifest(states: SnapshotManifestState[]) {
  const manifest: SnapshotManifest = {
    stationCount: states.reduce((sum, row) => sum + row.stationCount, 0),
    updatedAt: new Date().toISOString(),
    states,
  };
  const payloadJson = JSON.stringify(manifest);
  const etag = hashPayload(payloadJson);

  if (manifest.stationCount === 0) {
    const previous = await readLastGood("snapshot:manifest");
    if (previous) {
      return JSON.parse(previous.payloadJson) as SnapshotManifest;
    }
  }

  await db
    .insert(snapshotCache)
    .values({
      key: "manifest",
      etag,
      stationCount: manifest.stationCount,
      payloadJson,
      updatedAt: manifest.updatedAt,
    })
    .onConflictDoUpdate({
      target: snapshotCache.key,
      set: {
        etag,
        stationCount: manifest.stationCount,
        payloadJson,
        updatedAt: manifest.updatedAt,
      },
    });

  if (manifest.stationCount > 0) {
    await writeLastGood({
      key: "snapshot:manifest",
      etag,
      stationCount: manifest.stationCount,
      payloadJson,
      updatedAt: manifest.updatedAt,
    });
  }

  memoryCount.value = manifest.stationCount;
  memoryCount.expiresAt = Date.now() + 60 * 60 * 1000;
  return manifest;
}

export async function rebuildSnapshotsForStates(targetStates: AuState[]) {
  const rebuilt: SnapshotManifestState[] = [];
  for (const state of targetStates) {
    const snapshot = await buildStateSnapshot(state);
    rebuilt.push({
      state,
      stationCount: snapshot.stationCount,
      etag: snapshot.etag,
      updatedAt: snapshot.updatedAt,
    });
  }

  const [cachedManifest] = await db
    .select()
    .from(snapshotCache)
    .where(eq(snapshotCache.key, "manifest"))
    .limit(1);
  const existing = cachedManifest
    ? (JSON.parse(cachedManifest.payloadJson) as SnapshotManifest)
    : null;
  const byState = new Map((existing?.states ?? []).map((row) => [row.state, row]));
  for (const row of rebuilt) {
    byState.set(row.state, row);
  }

  const states = SNAPSHOT_STATES.map(
    (state) =>
      byState.get(state) ?? {
        state,
        stationCount: 0,
        etag: "",
        updatedAt: new Date().toISOString(),
      },
  );
  await writeManifest(states);
  return rebuilt;
}

export async function rebuildAllSnapshots() {
  const states: SnapshotManifestState[] = [];
  for (const state of SNAPSHOT_STATES) {
    const snapshot = await buildStateSnapshot(state);
    states.push({
      state,
      stationCount: snapshot.stationCount,
      etag: snapshot.etag,
      updatedAt: snapshot.updatedAt,
    });
  }

  return writeManifest(states);
}

export type CachedSnapshotManifest = {
  manifest: SnapshotManifest;
  etag: string;
};

export async function getSnapshotManifest(): Promise<SnapshotManifest> {
  try {
    const cached = await getCachedSnapshotManifest();
    if (cached) return cached.manifest;

    const missing = [];
    for (const state of AU_STATES) {
      missing.push(await getStateSnapshot(state));
    }
    return rebuildAllSnapshots();
  } catch (error) {
    const previous = await readLastGood("snapshot:manifest");
    if (previous) {
      return JSON.parse(previous.payloadJson) as SnapshotManifest;
    }
    const committed = await readCommittedSnapshotRow("manifest");
    if (committed) {
      await writeLastGood({
        key: "snapshot:manifest",
        etag: committed.etag,
        stationCount: committed.stationCount,
        payloadJson: committed.payloadJson,
        updatedAt: committed.updatedAt,
      });
      return JSON.parse(committed.payloadJson) as SnapshotManifest;
    }
    throw error;
  }
}

export async function getCachedSnapshotManifest(): Promise<CachedSnapshotManifest | null> {
  try {
    const [cached] = await db
      .select()
      .from(snapshotCache)
      .where(eq(snapshotCache.key, "manifest"))
      .limit(1);

    if (!cached) {
      const previous = await readLastGood("snapshot:manifest");
      if (!previous) return null;
      return {
        manifest: JSON.parse(previous.payloadJson) as SnapshotManifest,
        etag: previous.etag,
      };
    }

    if (cached.stationCount > 0) {
      await writeLastGood({
        key: "snapshot:manifest",
        etag: cached.etag,
        stationCount: cached.stationCount,
        payloadJson: cached.payloadJson,
        updatedAt: cached.updatedAt,
      });
    }

    return {
      manifest: JSON.parse(cached.payloadJson) as SnapshotManifest,
      etag: cached.etag,
    };
  } catch (error) {
    const previous = await readLastGood("snapshot:manifest");
    if (previous) {
      return {
        manifest: JSON.parse(previous.payloadJson) as SnapshotManifest,
        etag: previous.etag,
      };
    }
    const committed = await readCommittedSnapshotRow("manifest");
    if (committed) {
      await writeLastGood({
        key: "snapshot:manifest",
        etag: committed.etag,
        stationCount: committed.stationCount,
        payloadJson: committed.payloadJson,
        updatedAt: committed.updatedAt,
      });
      return {
        manifest: JSON.parse(committed.payloadJson) as SnapshotManifest,
        etag: committed.etag,
      };
    }
    throw error;
  }
}

export function snapshotBadRequestResponse(message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 400,
    headers: {
      "Cache-Control": SNAPSHOT_NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

export function snapshotErrorResponse(error: unknown): Response {
  return new Response(JSON.stringify({ error: "Snapshot unavailable" }), {
    status: 503,
    headers: {
      "Cache-Control": SNAPSHOT_NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

export async function getCachedStationCount(): Promise<number> {
  if (memoryCount.value !== null && Date.now() < memoryCount.expiresAt) {
    return memoryCount.value;
  }

  try {
    const manifest = await getSnapshotManifest();
    memoryCount.value = manifest.stationCount;
    memoryCount.expiresAt = Date.now() + 60 * 60 * 1000;
    return manifest.stationCount;
  } catch {
    const previous = await readLastGood("snapshot:manifest");
    if (previous) return previous.stationCount;
    const committed = await readCommittedSnapshotRow("manifest");
    if (committed) return committed.stationCount;
    try {
      const [row] = await db
        .select({ count: sql<number>`count(*)` })
        .from(stations)
        .where(eq(stations.isActive, true));
      return Number(row?.count ?? 0);
    } catch {
      return 0;
    }
  }
}

export function snapshotCacheControl(options?: { empty?: boolean }): string {
  return options?.empty ? SNAPSHOT_NO_STORE : SNAPSHOT_CACHE_CONTROL;
}

export function snapshotResponse(
  payload: unknown,
  etag: string,
  ifNoneMatch: string | null,
  options?: { empty?: boolean; version?: string },
) {
  const headers: Record<string, string> = {
    ETag: etag,
    "Cache-Control": snapshotCacheControl({ empty: options?.empty }),
    "Content-Type": "application/json; charset=utf-8",
  };
  if (options?.version) {
    headers["X-Snapshot-Version"] = options.version;
  }

  if (ifNoneMatch && ifNoneMatch === etag) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(JSON.stringify(payload), { status: 200, headers });
}

export function parseSnapshotState(value: string | null): AuState | null {
  if (!value) return null;
  const normalized = value.trim().toUpperCase();
  return isAuState(normalized) ? normalized : null;
}
