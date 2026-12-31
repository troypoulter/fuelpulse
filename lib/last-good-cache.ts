import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export type LastGoodEntry = {
  key: string;
  etag: string;
  payloadJson: string;
  updatedAt: string;
  stationCount: number;
};

const memory = new Map<string, LastGoodEntry>();

export const INGEST_INTERVAL_SECONDS = 20 * 60;

export const PUBLIC_READ_CACHE_CONTROL = `public, max-age=300, s-maxage=${INGEST_INTERVAL_SECONDS}, stale-while-revalidate=604800, stale-if-error=2592000`;

function cacheDir(): string {
  return process.env.LAST_GOOD_CACHE_DIR || join(process.cwd(), ".fuelpulse-last-good");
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

async function readBlob(key: string): Promise<LastGoodEntry | null> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return null;
  try {
    const response = await fetch(`https://blob.vercel-storage.com/${blobPathForKey(key)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    const parsed = (await response.json()) as LastGoodEntry;
    return isUsable(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function writeBlob(entry: LastGoodEntry): Promise<void> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return;
  try {
    await fetch(`https://blob.vercel-storage.com/${blobPathForKey(entry.key)}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "x-add-random-suffix": "false",
      },
      body: JSON.stringify(entry),
    });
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
}
