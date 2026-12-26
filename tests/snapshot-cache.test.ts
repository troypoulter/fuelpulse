import { describe, expect, it } from "vitest";
import {
  SNAPSHOT_CACHE_CONTROL,
  SNAPSHOT_NO_STORE,
  snapshotCacheControl,
  snapshotResponse,
} from "../lib/snapshot";

describe("snapshot cache headers", () => {
  it("never caches empty snapshots", () => {
    expect(snapshotCacheControl({ empty: true })).toBe(SNAPSHOT_NO_STORE);
    const response = snapshotResponse({ stations: [] }, '"empty"', null, {
      empty: true,
      version: "2026-12-26T00:00:00.000Z",
    });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("ETag")).toBe('"empty"');
    expect(response.headers.get("X-Snapshot-Version")).toBe(
      "2026-12-26T00:00:00.000Z",
    );
  });

  it("keeps ETag caching for populated snapshots", () => {
    expect(snapshotCacheControl({ empty: false })).toBe(SNAPSHOT_CACHE_CONTROL);
    const response = snapshotResponse(
      { stations: [{ id: 1 }] },
      '"live"',
      '"live"',
      { empty: false, version: "2026-12-26T01:00:00.000Z" },
    );
    expect(response.status).toBe(304);
    expect(response.headers.get("Cache-Control")).toBe(SNAPSHOT_CACHE_CONTROL);
    expect(response.headers.get("ETag")).toBe('"live"');
    expect(response.headers.get("X-Snapshot-Version")).toBe(
      "2026-12-26T01:00:00.000Z",
    );
  });
});
