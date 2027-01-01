import { eq } from "drizzle-orm";
import { db } from "../db";
import { snapshotCache } from "../db/schema";

/** Meta row in snapshot_cache — not a state snapshot payload. */
export const NSW_INCREMENTAL_NEEDS_FULL_KEY = "nsw_incremental_needs_full";

export function nswIngestUsesIncremental(options: {
  requestedIncremental: boolean;
  forceFull?: boolean;
  needsFullRecovery: boolean;
}): boolean {
  if (options.forceFull) return false;
  if (!options.requestedIncremental) return false;
  return !options.needsFullRecovery;
}

export async function getNswIncrementalNeedsFull(): Promise<boolean> {
  try {
    const [row] = await db
      .select({ payloadJson: snapshotCache.payloadJson })
      .from(snapshotCache)
      .where(eq(snapshotCache.key, NSW_INCREMENTAL_NEEDS_FULL_KEY))
      .limit(1);
    if (!row) return false;
    const payload = JSON.parse(row.payloadJson) as { needsFull?: boolean };
    return payload.needsFull === true;
  } catch {
    return false;
  }
}

export async function setNswIncrementalNeedsFull(needsFull: boolean): Promise<void> {
  const updatedAt = new Date().toISOString();
  const payloadJson = JSON.stringify({ needsFull });
  const etag = needsFull ? '"needs-full"' : '"ok"';
  await db
    .insert(snapshotCache)
    .values({
      key: NSW_INCREMENTAL_NEEDS_FULL_KEY,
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
