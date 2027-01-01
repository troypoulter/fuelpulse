import { eq } from "drizzle-orm";
import { db } from "../db";
import { snapshotCache } from "../db/schema";

/** Meta row in snapshot_cache — not a state snapshot payload. */
export const NSW_INCREMENTAL_LAST_SUCCESS_KEY = "nsw_incremental_last_success";

/** When last successful NSW persist is older than this, incremental runs upgrade to fetchAll. */
export const NSW_INCREMENTAL_STALE_MS = 2 * 60 * 60 * 1000;

export function nswIncrementalLastSuccessStale(
  lastSuccessAt: string | null,
  nowMs: number = Date.now(),
): boolean {
  if (!lastSuccessAt) return true;
  const at = Date.parse(lastSuccessAt);
  if (Number.isNaN(at)) return true;
  return nowMs - at > NSW_INCREMENTAL_STALE_MS;
}

export function nswIngestUsesIncremental(options: {
  requestedIncremental: boolean;
  forceFull?: boolean;
  lastSuccessStale: boolean;
}): boolean {
  if (options.forceFull) return false;
  if (!options.requestedIncremental) return false;
  return !options.lastSuccessStale;
}

export async function getNswIncrementalLastSuccessAt(): Promise<string | null> {
  try {
    const [row] = await db
      .select({ payloadJson: snapshotCache.payloadJson, updatedAt: snapshotCache.updatedAt })
      .from(snapshotCache)
      .where(eq(snapshotCache.key, NSW_INCREMENTAL_LAST_SUCCESS_KEY))
      .limit(1);
    if (!row) return null;
    const payload = JSON.parse(row.payloadJson) as { lastSuccessAt?: string };
    return payload.lastSuccessAt ?? row.updatedAt ?? null;
  } catch {
    return null;
  }
}

export async function recordNswIncrementalPersistSuccess(at = new Date()): Promise<void> {
  const lastSuccessAt = at.toISOString();
  const updatedAt = lastSuccessAt;
  const payloadJson = JSON.stringify({ lastSuccessAt });
  const etag = `"${lastSuccessAt}"`;
  await db
    .insert(snapshotCache)
    .values({
      key: NSW_INCREMENTAL_LAST_SUCCESS_KEY,
      etag,
      stationCount: 0,
      payloadJson,
      updatedAt,
    })
    .onConflictDoUpdate({
      target: snapshotCache.key,
      set: {
        etag,
        stationCount: 0,
        payloadJson,
        updatedAt,
      },
    });
}
