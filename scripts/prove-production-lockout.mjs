#!/usr/bin/env node
/**
 * Prove production lockout reads Blob last-good and never the example DB.
 *
 *   node --import tsx scripts/prove-production-lockout.mjs
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { del, put } from "@vercel/blob";
import { createClient } from "@libsql/client";

const PORT = 4412;
const HOST = "127.0.0.1";
const PATHS = [
  "fuelpulse-last-good/snapshot_NSW.json",
  "fuelpulse-last-good/snapshot_manifest.json",
  "fuelpulse-last-good/trends_sydney_E10_90.json",
];

function requireToken() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN is required for the production lockout proof");
  }
}

async function loadExamplePayloads() {
  const client = createClient({ url: "file:./fuelpulse_example.db" });
  const nsw = await client.execute({
    sql: "SELECT etag, stationCount, payloadJson, updatedAt FROM snapshot_cache WHERE key = ?",
    args: ["NSW"],
  });
  const manifest = await client.execute({
    sql: "SELECT etag, stationCount, payloadJson, updatedAt FROM snapshot_cache WHERE key = ?",
    args: ["manifest"],
  });
  client.close();
  const nswRow = nsw.rows[0];
  const manifestRow = manifest.rows[0];
  if (!nswRow || !manifestRow) {
    throw new Error("example DB is missing NSW or manifest snapshot_cache rows");
  }

  process.env.SKIP_ENV_VALIDATION = "true";
  process.env.DATABASE_AUTH_TOKEN ??= "notarealtoken";
  process.env.DATABASE_URL = "file:./fuelpulse_example.db";
  const trends = await import("../lib/trends.ts");
  const history = await trends.getPriceTrends({
    state: "NSW",
    fuelType: "E10",
    days: 90,
    region: "sydney",
  });

  return {
    snapshot: {
      key: "snapshot:NSW",
      etag: String(nswRow.etag),
      stationCount: Number(nswRow.stationCount),
      payloadJson: String(nswRow.payloadJson),
      updatedAt: String(nswRow.updatedAt),
    },
    manifest: {
      key: "snapshot:manifest",
      etag: String(manifestRow.etag),
      stationCount: Number(manifestRow.stationCount),
      payloadJson: String(manifestRow.payloadJson),
      updatedAt: String(manifestRow.updatedAt),
    },
    trends: {
      key: "trends:sydney|E10|90",
      etag: history.etag,
      stationCount: Math.max(history.payload.series.length, 1),
      payloadJson: JSON.stringify(history.payload),
      updatedAt: history.payload.updatedAt,
    },
  };
}

async function seedBlob(entries) {
  for (const entry of Object.values(entries)) {
    const safe = entry.key.replace(/[^a-zA-Z0-9._-]+/g, "_");
    await put(`fuelpulse-last-good/${safe}.json`, JSON.stringify(entry), {
      access: "private",
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: "application/json",
    });
  }
}

async function clearBlob() {
  try {
    await del(PATHS);
  } catch {
    return;
  }
}

async function waitForServer(url, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status > 0) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error("production server did not start");
}

async function withProductionServer(cacheDir, run) {
  const child = spawn(process.execPath, [".output/server/index.mjs"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      HOST,
      PORT: String(PORT),
      SKIP_ENV_VALIDATION: "true",
      VERCEL_ENV: "production",
      DATABASE_URL: "http://127.0.0.1:9",
      DATABASE_AUTH_TOKEN: "notarealtoken",
      LAST_GOOD_CACHE_DIR: cacheDir,
    },
    stdio: "ignore",
  });
  try {
    await waitForServer(`http://${HOST}:${PORT}/`);
    return await run();
  } finally {
    child.kill("SIGTERM");
  }
}

async function readJson(path) {
  const response = await fetch(`http://${HOST}:${PORT}${path}`);
  const body = await response.json();
  return { status: response.status, body };
}

requireToken();
const cacheDir = await mkdtemp(join(tmpdir(), "fuelpulse-prod-blob-"));
const report = {};

try {
  await clearBlob();
  const empty = await withProductionServer(cacheDir, async () => ({
    snapshot: await readJson("/api/snapshot?state=NSW"),
    trends: await readJson("/api/trends?fuelType=E10&days=90&lat=-33.704&lng=151.099"),
  }));
  report.emptyBlob = {
    snapshotStatus: empty.snapshot.status,
    snapshotError: empty.snapshot.body.error ?? null,
    trendsStatus: empty.trends.status,
    trendsError: empty.trends.body.error ?? null,
  };

  const payloads = await loadExamplePayloads();
  await seedBlob(payloads);
  await rm(cacheDir, { recursive: true, force: true });
  const seededDir = await mkdtemp(join(tmpdir(), "fuelpulse-prod-blob-"));
  const seeded = await withProductionServer(seededDir, async () => ({
    snapshot: await readJson("/api/snapshot?state=NSW"),
    trends: await readJson("/api/trends?fuelType=E10&days=90&lat=-33.704&lng=151.099"),
  }));
  report.seededBlob = {
    snapshotStatus: seeded.snapshot.status,
    stationCount: seeded.snapshot.body.stationCount ?? 0,
    hornsby: Array.isArray(seeded.snapshot.body.stations)
      ? seeded.snapshot.body.stations.some((station) => /Hornsby/i.test(station.name))
      : false,
    trendsStatus: seeded.trends.status,
    trendsRegion: seeded.trends.body.region ?? null,
  };
  await rm(seededDir, { recursive: true, force: true });
} finally {
  await clearBlob();
  await rm(cacheDir, { recursive: true, force: true });
}

const ok =
  report.emptyBlob.snapshotStatus === 503 &&
  report.emptyBlob.trendsStatus === 503 &&
  report.seededBlob.snapshotStatus === 200 &&
  report.seededBlob.stationCount > 0 &&
  report.seededBlob.trendsStatus === 200 &&
  Boolean(report.seededBlob.trendsRegion);

console.log(JSON.stringify(report, null, 2));
if (!ok) process.exit(1);
