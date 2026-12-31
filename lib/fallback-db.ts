import { createClient, type Client } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { access, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as schema from "./db/schema";

const FALLBACK_DB_NAME = "fuelpulse_example.db";

export function exampleFallbackEnabled(): boolean {
  return process.env.VERCEL_ENV !== "production";
}

let fallbackDb: ReturnType<typeof drizzle<typeof schema>> | null = null;
let fallbackPathPromise: Promise<string | null> | null = null;

async function pathIfPresent(path: string): Promise<string | null> {
  try {
    await access(path);
    return path;
  } catch {
    return null;
  }
}

async function materializeBundledFallbackDb(): Promise<string | null> {
  try {
    const { useStorage } = await import("nitro/storage");
    const raw = await useStorage("assets:fallback").getItemRaw(FALLBACK_DB_NAME);
    if (!raw) return null;
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as ArrayBuffer);
    const out = join(tmpdir(), "fuelpulse-committed-fallback.db");
    await writeFile(out, bytes);
    return out;
  } catch {
    return null;
  }
}

async function resolveFallbackDbPath(): Promise<string | null> {
  return (
    (await pathIfPresent(join(process.cwd(), FALLBACK_DB_NAME))) ??
    (await materializeBundledFallbackDb())
  );
}

export async function getFallbackDb() {
  if (!exampleFallbackEnabled()) return null;
  if (fallbackDb) return fallbackDb;
  fallbackPathPromise ??= resolveFallbackDbPath();
  const path = await fallbackPathPromise;
  if (!path) return null;
  const client: Client = createClient({ url: `file:${path}` });
  fallbackDb = drizzle(client, { schema });
  return fallbackDb;
}

export async function readCommittedSnapshotRow(key: string) {
  const database = await getFallbackDb();
  if (!database) return null;
  const [row] = await database
    .select()
    .from(schema.snapshotCache)
    .where(eq(schema.snapshotCache.key, key))
    .limit(1);
  if (!row || row.stationCount <= 0) return null;
  return row;
}
