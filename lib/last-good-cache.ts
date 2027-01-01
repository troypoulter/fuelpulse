import { get, put } from "@vercel/blob";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export type LastGoodEntry = {
  key: string;
  etag: string;
  payloadJson: string;
  updatedAt: string;
  stationCount: number;
};

const memory = new Map<string, LastGoodEntry>();
const blobEtags = new Map<string, string>();

export const INGEST_INTERVAL_SECONDS = 20 * 60;

export const PUBLIC_READ_CACHE_CONTROL = `public, max-age=300, s-maxage=${INGEST_INTERVAL_SECONDS}, stale-while-revalidate=604800, stale-if-error=2592000`;

export function lastGoodCacheDir(): string {
  return process.env.LAST_GOOD_CACHE_DIR || join(tmpdir(), ".fuelpulse-last-good");
}

function cacheDir(): string {
  return lastGoodCacheDir();
}

function filePathForKey(key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9._-]+/g, "_");
  return join(cacheDir(), `${safe}.json`);
}

function blobPathForKey(key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9._-]+/g, "_");
  return `fuelpulse-last-good/${safe}.json`;
}

function isUsable(entry: LastGoodEntry | null | undefined): entry is LastGoodEntry {
  return Boolean(entry && entry.payloadJson && entry.stationCount > 0);
}

function blobConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function blobWritesEnabled(): boolean {
  return blobConfigured() && process.env.VERCEL_ENV === "production";
}

async function readBlob(key: string): Promise<LastGoodEntry | null> {
  if (!blobConfigured()) return null;
  try {
    const result = await get(blobPathForKey(key), {
      access: "private",
      useCache: false,
    });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const parsed = JSON.parse(await new Response(result.stream).text()) as LastGoodEntry;
    if (!isUsable(parsed)) return null;
    blobEtags.set(key, parsed.etag);
    return parsed;
  } catch {
    return null;
  }
}

async function writeBlob(entry: LastGoodEntry): Promise<void> {
  if (!blobWritesEnabled()) return;
  if (blobEtags.get(entry.key) === entry.etag) return;
  try {
    const existing = await readBlob(entry.key);
    if (existing?.etag === entry.etag) return;
    await put(blobPathForKey(entry.key), JSON.stringify(entry), {
      access: "private",
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: "application/json",
    });
    blobEtags.set(entry.key, entry.etag);
  } catch (error) {
    console.error("Last-good blob write failed", error);
  }
}

export async function readLastGood(key: string): Promise<LastGoodEntry | null> {
  const cached = memory.get(key);
  if (isUsable(cached)) return cached;

  try {
    const raw = await readFile(filePathForKey(key), "utf8");
    const parsed = JSON.parse(raw) as LastGoodEntry;
    if (isUsable(parsed)) {
      memory.set(key, parsed);
      return parsed;
    }
  } catch {
    // Cold instances start with an empty filesystem cache.
  }

  const blob = await readBlob(key);
  if (blob) {
    memory.set(key, blob);
    return blob;
  }
  return null;
}

export async function writeLastGood(entry: LastGoodEntry): Promise<void> {
  if (!isUsable(entry)) return;

  memory.set(entry.key, entry);
  const path = filePathForKey(entry.key);
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(entry));
  } catch (error) {
    console.error("Last-good filesystem write failed", error);
  }
  await writeBlob(entry);
}

export function resetLastGoodMemory(): void {
  memory.clear();
  blobEtags.clear();
}
