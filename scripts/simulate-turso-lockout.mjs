#!/usr/bin/env node
/**
 * Prove snapshot and trends keep serving after a simulated Turso BLOCKED lockout.
 *
 *   DATABASE_URL=file:./fuelpulse_example.db node --import tsx scripts/simulate-turso-lockout.mjs
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.SKIP_ENV_VALIDATION = "true";
process.env.DATABASE_AUTH_TOKEN ??= "notarealtoken";
process.env.DATABASE_URL ??= "file:./fuelpulse_example.db";
process.env.LAST_GOOD_CACHE_DIR ??= "./tmp/last-good-lockout";

const snapshot = await import("../lib/snapshot.ts");
const trends = await import("../lib/trends.ts");
const lastGood = await import("../lib/last-good-cache.ts");
const dbModule = await import("../lib/db/index.ts");

lastGood.resetLastGoodMemory();
trends.resetTrendsCache();

const firstSnapshot = await snapshot.getStateSnapshot("NSW");
const firstTrends = await trends.getPriceTrends({
  state: "NSW",
  fuelType: "U91",
  days: 90,
  region: "sydney",
});

const original = dbModule.client.execute.bind(dbModule.client);
const originalBatch = dbModule.client.batch.bind(dbModule.client);
const blocked = async () => {
  const error = new Error("BLOCKED: monthly rows read limit exceeded");
  error.code = "BLOCKED";
  throw error;
};
dbModule.client.execute = blocked;
dbModule.client.batch = blocked;

lastGood.resetLastGoodMemory();
trends.resetTrendsCache();

const fallbackSnapshot = await snapshot.getStateSnapshot("NSW");
const fallbackTrends = await trends.getPriceTrends({
  state: "NSW",
  fuelType: "U91",
  days: 90,
  region: "sydney",
});

const coldDir = await mkdtemp(join(tmpdir(), "fuelpulse-cold-lockout-"));
process.env.LAST_GOOD_CACHE_DIR = coldDir;
lastGood.resetLastGoodMemory();
trends.resetTrendsCache();

const coldSnapshot = await snapshot.getStateSnapshot("NSW");
const coldManifest = await snapshot.getSnapshotManifest();
const coldTrends = await trends.getPriceTrends({
  state: "NSW",
  fuelType: "E10",
  days: 90,
  region: "sydney",
});

dbModule.client.execute = original;
dbModule.client.batch = originalBatch;
await rm(coldDir, { recursive: true, force: true });

const report = {
  snapshot: {
    beforeStations: firstSnapshot.stations.length,
    afterStations: fallbackSnapshot.stations.length,
    sameEtag: firstSnapshot.etag === fallbackSnapshot.etag,
  },
  trends: {
    beforePoints: firstTrends.payload.series.length,
    afterPoints: fallbackTrends.payload.series.length,
    sameEtag: firstTrends.etag === fallbackTrends.etag,
  },
  cold: {
    snapshotStations: coldSnapshot.stations.length,
    hornsby: coldSnapshot.stations.some((station) => /Hornsby/i.test(station.name)),
    manifestStations: coldManifest.stationCount,
    trendsRegion: coldTrends.payload.region,
  },
};

if (
  report.snapshot.afterStations === 0 ||
  !report.snapshot.sameEtag ||
  (report.trends.beforePoints > 0 && !report.trends.sameEtag) ||
  report.cold.snapshotStations === 0 ||
  !report.cold.hornsby ||
  report.cold.manifestStations === 0 ||
  !report.cold.trendsRegion
) {
  console.error(JSON.stringify(report, null, 2));
  process.exit(1);
}

console.log(JSON.stringify(report, null, 2));
dbModule.client.close();
