import type { AuState } from "./states";
import type { CachedStateSnapshot } from "./snapshot-client";

const DB_NAME = "fuelpulse-snapshots";
const DB_VERSION = 1;
const STORE = "states";

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "state" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbReadSnapshot(
  state: AuState,
): Promise<CachedStateSnapshot | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readonly");
    const store = tx.objectStore(STORE);
    const get = store.get(state);
    get.onsuccess = () => {
      resolve((get.result as CachedStateSnapshot | undefined) ?? null);
    };
    get.onerror = () => resolve(null);
    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      resolve(null);
      db.close();
    };
  });
}

export async function idbWriteSnapshot(snapshot: CachedStateSnapshot): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(snapshot);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

export async function idbReadAllSnapshots(): Promise<CachedStateSnapshot[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readonly");
    const store = tx.objectStore(STORE);
    const getAll = store.getAll();
    getAll.onsuccess = () => {
      resolve((getAll.result as CachedStateSnapshot[]) ?? []);
    };
    getAll.onerror = () => resolve([]);
    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      resolve([]);
      db.close();
    };
  });
}