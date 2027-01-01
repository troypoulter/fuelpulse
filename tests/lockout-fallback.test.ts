import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIsolatedExampleDb, type IsolatedExampleDb } from "./helpers/isolated-example-db";

describe("lockout fallback", () => {
  let isolated: IsolatedExampleDb;
  let cacheDir: string;

  beforeAll(async () => {
    cacheDir = await mkdtemp(join(tmpdir(), "fuelpulse-last-good-"));
    process.env.LAST_GOOD_CACHE_DIR = cacheDir;
    isolated = await createIsolatedExampleDb();
  });

  afterAll(async () => {
    await isolated.cleanup();
    await rm(cacheDir, { recursive: true, force: true });
  });

  it("stores filesystem last-good under os.tmpdir() by default", async () => {
    const prev = process.env.LAST_GOOD_CACHE_DIR;
    delete process.env.LAST_GOOD_CACHE_DIR;
    const lastGood = await import("../lib/last-good-cache");
    expect(lastGood.lastGoodCacheDir()).toBe(join(tmpdir(), ".fuelpulse-last-good"));
    if (prev === undefined) {
      delete process.env.LAST_GOOD_CACHE_DIR;
    } else {
      process.env.LAST_GOOD_CACHE_DIR = prev;
    }
  });

  it("serves the last good snapshot after Turso reads fail", async () => {
    const snapshot = await import("../lib/snapshot");
    const dbModule = await import("../lib/db");
    const lastGood = await import("../lib/last-good-cache");
    lastGood.resetLastGoodMemory();

    const first = await snapshot.getStateSnapshot("NSW");
    expect(first.stations.length).toBeGreaterThan(0);

    const original = dbModule.client.execute.bind(dbModule.client);
    dbModule.client.execute = (async () => {
      const error = new Error("BLOCKED: monthly rows read limit exceeded");
      (error as Error & { code: string }).code = "BLOCKED";
      throw error;
    }) as typeof dbModule.client.execute;

    try {
      lastGood.resetLastGoodMemory();
      const fallback = await snapshot.getStateSnapshot("NSW");
      expect(fallback.stationCount).toBe(first.stationCount);
      expect(fallback.stations.length).toBe(first.stations.length);
      expect(fallback.etag).toBe(first.etag);
    } finally {
      dbModule.client.execute = original;
    }
  });

  it("upgrades stale NSW incremental ingests using last-success timestamp", async () => {
    const recovery = await import("../lib/fuelApi/nsw-ingest-recovery");
    const now = Date.parse("2026-01-01T12:00:00.000Z");
    const fresh = "2026-01-01T11:30:00.000Z";
    const stale = "2026-01-01T09:00:00.000Z";

    expect(recovery.nswIncrementalLastSuccessStale(null, now)).toBe(true);
    expect(recovery.nswIncrementalLastSuccessStale(stale, now)).toBe(true);
    expect(recovery.nswIncrementalLastSuccessStale(fresh, now)).toBe(false);
    expect(
      recovery.nswIngestUsesIncremental({
        requestedIncremental: true,
        lastSuccessStale: false,
      }),
    ).toBe(true);
    expect(
      recovery.nswIngestUsesIncremental({
        requestedIncremental: true,
        lastSuccessStale: true,
      }),
    ).toBe(false);
    expect(
      recovery.nswIngestUsesIncremental({
        requestedIncremental: true,
        forceFull: true,
        lastSuccessStale: true,
      }),
    ).toBe(false);

    await recovery.recordNswIncrementalPersistSuccess(new Date(fresh));
    expect(await recovery.getNswIncrementalLastSuccessAt()).toBe(fresh);
  });

  it("does not replace a good last-good payload with an empty rebuild", async () => {
    const lastGood = await import("../lib/last-good-cache");
    lastGood.resetLastGoodMemory();
    await lastGood.writeLastGood({
      key: "snapshot:NSW",
      etag: '"keep-me"',
      stationCount: 12,
      payloadJson: JSON.stringify({
        state: "NSW",
        stationCount: 12,
        updatedAt: "2026-12-01T00:00:00.000Z",
        stations: [{ id: 1 }],
      }),
      updatedAt: "2026-12-01T00:00:00.000Z",
    });

    await lastGood.writeLastGood({
      key: "snapshot:NSW",
      etag: '"empty"',
      stationCount: 0,
      payloadJson: JSON.stringify({
        state: "NSW",
        stationCount: 0,
        updatedAt: "2026-12-02T00:00:00.000Z",
        stations: [],
      }),
      updatedAt: "2026-12-02T00:00:00.000Z",
    });

    lastGood.resetLastGoodMemory();
    const kept = await lastGood.readLastGood("snapshot:NSW");
    expect(kept?.etag).toBe('"keep-me"');
    expect(kept?.stationCount).toBe(12);
  });

  it("serves last good trends after a blocked history read", async () => {
    const trends = await import("../lib/trends");
    const dbModule = await import("../lib/db");
    const lastGood = await import("../lib/last-good-cache");
    trends.resetTrendsCache();
    lastGood.resetLastGoodMemory();

    const first = await trends.getPriceTrends({
      state: "NSW",
      fuelType: "U91",
      days: 90,
      region: "sydney",
    });

    const original = dbModule.client.execute.bind(dbModule.client);
    dbModule.client.execute = (async () => {
      const error = new Error("BLOCKED: monthly rows read limit exceeded");
      (error as Error & { code: string }).code = "BLOCKED";
      throw error;
    }) as typeof dbModule.client.execute;

    try {
      trends.resetTrendsCache();
      lastGood.resetLastGoodMemory();
      const fallback = await trends.getPriceTrends({
        state: "NSW",
        fuelType: "U91",
        days: 90,
        region: "sydney",
      });
      if (first.payload.series.length > 0) {
        expect(fallback.payload.series.length).toBe(first.payload.series.length);
        expect(fallback.etag).toBe(first.etag);
      } else {
        expect(fallback.payload.region).toBeTruthy();
        expect(fallback.etag).toBeTruthy();
      }
    } finally {
      dbModule.client.execute = original;
    }
  });

  it("serves the committed snapshot on a cold instance when Turso is blocked", async () => {
    const snapshot = await import("../lib/snapshot");
    const dbModule = await import("../lib/db");
    const lastGood = await import("../lib/last-good-cache");
    const coldDir = await mkdtemp(join(tmpdir(), "fuelpulse-cold-lockout-"));
    process.env.LAST_GOOD_CACHE_DIR = coldDir;
    lastGood.resetLastGoodMemory();

    const original = dbModule.client.execute.bind(dbModule.client);
    dbModule.client.execute = (async () => {
      const error = new Error("BLOCKED: monthly rows read limit exceeded");
      (error as Error & { code: string }).code = "BLOCKED";
      throw error;
    }) as typeof dbModule.client.execute;

    try {
      const fallback = await snapshot.getStateSnapshot("NSW");
      expect(fallback.stations.length).toBeGreaterThan(0);
      expect(fallback.stations.some((station) => /Hornsby/i.test(station.name))).toBe(true);
      const manifest = await snapshot.getSnapshotManifest();
      expect(manifest.stationCount).toBeGreaterThan(0);
    } finally {
      dbModule.client.execute = original;
      process.env.LAST_GOOD_CACHE_DIR = cacheDir;
      await rm(coldDir, { recursive: true, force: true });
    }
  });

  it("serves committed trends on a cold instance when Turso is blocked", async () => {
    const trends = await import("../lib/trends");
    const dbModule = await import("../lib/db");
    const lastGood = await import("../lib/last-good-cache");
    const coldDir = await mkdtemp(join(tmpdir(), "fuelpulse-cold-trends-"));
    process.env.LAST_GOOD_CACHE_DIR = coldDir;
    trends.resetTrendsCache();
    lastGood.resetLastGoodMemory();

    const original = dbModule.client.execute.bind(dbModule.client);
    dbModule.client.execute = (async () => {
      const error = new Error("BLOCKED: monthly rows read limit exceeded");
      (error as Error & { code: string }).code = "BLOCKED";
      throw error;
    }) as typeof dbModule.client.execute;

    try {
      const fallback = await trends.getPriceTrends({
        state: "NSW",
        fuelType: "E10",
        days: 90,
        region: "sydney",
      });
      expect(fallback.payload.region).toBeTruthy();
      expect(fallback.etag).toBeTruthy();
    } finally {
      dbModule.client.execute = original;
      process.env.LAST_GOOD_CACHE_DIR = cacheDir;
      await rm(coldDir, { recursive: true, force: true });
    }
  });

  it("does not serve the example database in production when last-good is empty", async () => {
    const snapshot = await import("../lib/snapshot");
    const trends = await import("../lib/trends");
    const dbModule = await import("../lib/db");
    const lastGood = await import("../lib/last-good-cache");
    const coldDir = await mkdtemp(join(tmpdir(), "fuelpulse-prod-lockout-"));
    const previousEnv = process.env.VERCEL_ENV;
    process.env.VERCEL_ENV = "production";
    process.env.LAST_GOOD_CACHE_DIR = coldDir;
    lastGood.resetLastGoodMemory();
    trends.resetTrendsCache();

    const original = dbModule.client.execute.bind(dbModule.client);
    dbModule.client.execute = (async () => {
      const error = new Error("BLOCKED: monthly rows read limit exceeded");
      (error as Error & { code: string }).code = "BLOCKED";
      throw error;
    }) as typeof dbModule.client.execute;

    try {
      await expect(snapshot.getStateSnapshot("NSW")).rejects.toThrow();
      await expect(snapshot.getSnapshotManifest()).rejects.toThrow();
      await expect(
        trends.getPriceTrends({
          state: "NSW",
          fuelType: "E10",
          days: 90,
          region: "sydney",
        }),
      ).rejects.toThrow();
    } finally {
      dbModule.client.execute = original;
      process.env.LAST_GOOD_CACHE_DIR = cacheDir;
      if (previousEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = previousEnv;
      await rm(coldDir, { recursive: true, force: true });
    }
  });

  it("uses long-lived CDN cache headers for successful snapshots", async () => {
    const snapshot = await import("../lib/snapshot");
    expect(snapshot.SNAPSHOT_CACHE_CONTROL).toContain("s-maxage=1200");
    expect(snapshot.SNAPSHOT_CACHE_CONTROL).toContain("stale-while-revalidate=604800");
    expect(snapshot.SNAPSHOT_CACHE_CONTROL).toContain("stale-if-error=2592000");
  });
});
