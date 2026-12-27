import {
  MANIFEST_STORAGE_KEY,
  SNAPSHOT_STORAGE_PREFIX,
  readPrefs,
} from "./prefs";
import { idbReadSnapshot, idbWriteSnapshot } from "./snapshot-idb";
import {
  ACTIVE_STATES,
  isAuState,
  stateFromLatLng,
  statesOverlappingBounds,
  type AuState,
} from "./states";
import type { SnapshotManifest, SnapshotStation, StateSnapshot } from "./snapshot";
import { sanitizeSnapshotStations } from "./price-freshness";
import { expandHoursFromSnapshot } from "./hours";

export type CachedStateSnapshot = StateSnapshot & {
  lastCheckedAt: string;
};

type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

const MANIFEST_ETAG_KEY = "fuelpulse:snapshot:manifest:etag";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function connection(): NetworkInformationLike | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { connection?: NetworkInformationLike })
    .connection;
}

export function saveDataEnabled(): boolean {
  return connection()?.saveData === true;
}

export function resolveInitialState(geoState?: AuState | null): AuState {
  const prefs = readPrefs();
  if (prefs.lastState && isAuState(prefs.lastState)) {
    return prefs.lastState;
  }
  if (prefs.lastLat != null && prefs.lastLng != null) {
    return stateFromLatLng(prefs.lastLat, prefs.lastLng);
  }
  if (geoState && isAuState(geoState)) {
    return geoState;
  }
  return "NSW";
}

export function hydrateInitialSnapshot(
  geoState?: AuState | null,
): CachedStateSnapshot | null {
  return readCachedState(resolveInitialState(geoState));
}

export function afterFirstPaint(task: () => void) {
  if (typeof window === "undefined") {
    task();
    return;
  }

  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      const idle = (
        window as Window & {
          requestIdleCallback?: (
            callback: () => void,
            options?: { timeout: number },
          ) => number;
        }
      ).requestIdleCallback;
      if (idle) {
        idle(task, { timeout: 1500 });
        return;
      }
      window.setTimeout(task, 0);
    });
  });
}

export async function detectGeoState(
  timeoutMs = 2500,
): Promise<AuState | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return null;
  }

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), timeoutMs);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        window.clearTimeout(timer);
        resolve(
          stateFromLatLng(
            position.coords.latitude,
            position.coords.longitude,
          ),
        );
      },
      () => {
        window.clearTimeout(timer);
        resolve(null);
      },
      { maximumAge: 300_000, timeout: timeoutMs },
    );
  });
}

export function expandSnapshotStationHours(
  station: SnapshotStation,
): SnapshotStation {
  if (!station.hours) return station;
  const hours = expandHoursFromSnapshot(station.hours);
  return hours && hours !== station.hours ? { ...station, hours } : station;
}

function sanitizeCachedSnapshot(snapshot: CachedStateSnapshot): CachedStateSnapshot {
  const stations = sanitizeSnapshotStations(snapshot.stations ?? []).map(
    expandSnapshotStationHours,
  );
  return {
    ...snapshot,
    stations,
    stationCount: stations.length,
  };
}

export function readCachedState(state: AuState): CachedStateSnapshot | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(`${SNAPSHOT_STORAGE_PREFIX}${state}`);
    return raw ? sanitizeCachedSnapshot(JSON.parse(raw) as CachedStateSnapshot) : null;
  } catch {
    return null;
  }
}

export function writeCachedState(snapshot: CachedStateSnapshot) {
  const store = storage();
  if (!store) return;
  store.setItem(
    `${SNAPSHOT_STORAGE_PREFIX}${snapshot.state}`,
    JSON.stringify(snapshot),
  );
  if (typeof window !== "undefined") {
    afterFirstPaint(() => {
      void idbWriteSnapshot(snapshot).catch(() => undefined);
    });
  }
}

export async function readCachedStateAsync(
  state: AuState,
): Promise<CachedStateSnapshot | null> {
  const fromLocal = readCachedState(state);
  if (fromLocal) return fromLocal;
  const fromIdb = await idbReadSnapshot(state);
  if (fromIdb) {
    writeCachedState(fromIdb);
    return fromIdb;
  }
  return null;
}

export function readCachedManifest(): SnapshotManifest | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(MANIFEST_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SnapshotManifest) : null;
  } catch {
    return null;
  }
}

export function readCachedStates(states: AuState[]): CachedStateSnapshot[] {
  return states
    .map((state) => readCachedState(state))
    .filter((row): row is CachedStateSnapshot => Boolean(row));
}

async function fetchWithEtag<T>(
  url: string,
  etag?: string,
): Promise<{ status: number; etag: string | null; data: T | null }> {
  const headers = new Headers();
  if (etag) headers.set("If-None-Match", etag);
  const response = await fetch(url, { headers });
  if (response.status === 304) {
    return {
      status: 304,
      etag: etag ?? response.headers.get("etag"),
      data: null,
    };
  }
  if (!response.ok) {
    throw new Error(`Snapshot request failed: ${response.status}`);
  }
  return {
    status: response.status,
    etag: response.headers.get("etag"),
    data: (await response.json()) as T,
  };
}

export async function loadStateSnapshot(
  state: AuState,
  options?: { force?: boolean },
): Promise<CachedStateSnapshot> {
  const cached = readCachedState(state);
  const now = new Date().toISOString();

  try {
    const result = await fetchWithEtag<StateSnapshot>(
      `/api/snapshot?state=${state}`,
      options?.force ? undefined : cached?.etag,
    );

    if (result.status === 304 && cached) {
      const next = sanitizeCachedSnapshot({ ...cached, lastCheckedAt: now });
      writeCachedState(next);
      return next;
    }

    if (result.data) {
      const next = sanitizeCachedSnapshot({
        ...result.data,
        etag: result.etag ?? result.data.etag,
        lastCheckedAt: now,
      });
      writeCachedState(next);
      return next;
    }
  } catch (error) {
    if (cached) return cached;
    throw error;
  }

  if (cached) return cached;
  throw new Error("Snapshot unavailable");
}

export async function loadManifest(): Promise<SnapshotManifest | null> {
  try {
    const store = storage();
    const cached = readCachedManifest();
    const cachedEtag = store?.getItem(MANIFEST_ETAG_KEY) ?? undefined;
    const result = await fetchWithEtag<SnapshotManifest>(
      "/api/snapshot/manifest",
      cachedEtag,
    );
    if (result.status === 304) {
      return cached;
    }
    if (result.data) {
      store?.setItem(MANIFEST_STORAGE_KEY, JSON.stringify(result.data));
      if (result.etag) store?.setItem(MANIFEST_ETAG_KEY, result.etag);
      return result.data;
    }
    return cached;
  } catch {
    return readCachedManifest();
  }
}

export async function loadInitialStateSnapshot(
  geoState?: AuState | null,
  onRevalidated?: (snapshot: CachedStateSnapshot) => void,
): Promise<CachedStateSnapshot> {
  const state = resolveInitialState(geoState);
  const cached = readCachedState(state) ?? (await readCachedStateAsync(state));
  if (cached) {
    void loadStateSnapshot(state)
      .then((snapshot) => onRevalidated?.(snapshot))
      .catch(() => undefined);
    return cached;
  }
  return loadStateSnapshot(state);
}

export function shouldEagerPrefetchOtherStates(): boolean {
  return false;
}

export async function prefetchRemainingActiveStates(
  currentState: AuState,
  onStateLoaded?: (snapshot: CachedStateSnapshot) => void,
) {
  if (!shouldEagerPrefetchOtherStates() || saveDataEnabled()) {
    return;
  }

  const manifest = await loadManifest();
  const activeFromManifest = (manifest?.states ?? [])
    .filter((row) => row.stationCount > 0)
    .map((row) => row.state);
  const queue = (activeFromManifest.length > 0
    ? activeFromManifest
    : ACTIVE_STATES
  ).filter((state) => state !== currentState);

  for (const state of queue) {
    try {
      const snapshot = await loadStateSnapshot(state);
      onStateLoaded?.(snapshot);
    } catch {
      // Keep going so one missing state cannot block the rest.
    }
  }
}

export function statesToLoadOnDemand(options: {
  loaded: Iterable<AuState>;
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  lat: number;
  lng: number;
}): AuState[] {
  const loaded = new Set(options.loaded);
  const needed = new Set(statesOverlappingBounds(options.bounds));
  needed.add(stateFromLatLng(options.lat, options.lng));
  return [...needed].filter((state) => !loaded.has(state));
}

export function shouldPrefetchNeighbours(): boolean {
  if (saveDataEnabled()) return false;
  return connection()?.effectiveType === "4g";
}

export function formatFreshness(
  updatedAt?: string,
  lastCheckedAt?: string,
): string {
  const stamp = lastCheckedAt ?? updatedAt;
  if (!stamp) return "Checking prices";
  const deltaMs = Date.now() - new Date(stamp).getTime();
  const minutes = Math.max(0, Math.round(deltaMs / 60000));
  if (lastCheckedAt && minutes < 1) return "Checked just now";
  if (minutes < 1) return "Updated just now";
  if (minutes < 60) return `Updated ${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return `Updated ${hours}h ago`;
}
