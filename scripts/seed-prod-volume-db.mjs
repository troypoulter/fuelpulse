#!/usr/bin/env node
/**
 * Seed a local SQLite file at roughly FuelPulse production volume:
 * ~4,600 stations, ~15,000 current prices, ~460,000 history rows.
 *
 * Usage:
 *   node scripts/seed-prod-volume-db.mjs [--out file:./tmp/fuelpulse-prod-volume.db]
 */
import { createClient } from "@libsql/client";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runMigrations } from "./migrate.mjs";

const EXAMPLE_DB_PATH = resolve("fuelpulse_example.db");

const DEFAULT_OUT = "file:./tmp/fuelpulse-prod-volume.db";

const STATE_PLAN = [
  { state: "NSW", stations: 2100, lat: -33.87, lng: 151.21 },
  { state: "VIC", stations: 700, lat: -37.81, lng: 144.96 },
  { state: "QLD", stations: 650, lat: -27.47, lng: 153.03 },
  { state: "WA", stations: 420, lat: -31.95, lng: 115.86 },
  { state: "SA", stations: 380, lat: -34.93, lng: 138.6 },
  { state: "TAS", stations: 180, lat: -42.88, lng: 147.33 },
  { state: "ACT", stations: 90, lat: -35.28, lng: 149.13 },
  { state: "NT", stations: 80, lat: -12.46, lng: 130.84 },
];

const FUEL_TYPES = ["E10", "U91", "P95", "DL"];
const HISTORY_DAYS = 100;
const TARGET_HISTORY_ROWS = 460_000;

function parseOut(argv) {
  const idx = argv.indexOf("--out");
  if (idx >= 0 && argv[idx + 1]) return argv[idx + 1];
  return process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith("file:")
    ? process.env.DATABASE_URL
    : DEFAULT_OUT;
}

function filePathFromUrl(url) {
  return url.startsWith("file:") ? url.slice("file:".length) : url;
}

function isoDaysAgo(daysAgo, hour = 3) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - daysAgo);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
}

async function insertBatches(client, sql, rows, batchSize = 200) {
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    await client.batch(
      chunk.map((args) => ({ sql, args })),
      "write",
    );
  }
}

export async function seedProdVolumeDb(options = {}) {
  const databaseUrl = options.databaseUrl ?? DEFAULT_OUT;
  const filePath = resolve(filePathFromUrl(databaseUrl));
  await mkdir(dirname(filePath), { recursive: true });
  await rm(filePath, { force: true });
  await rm(`${filePath}-wal`, { force: true });
  await rm(`${filePath}-shm`, { force: true });
  await copyFile(EXAMPLE_DB_PATH, filePath);

  const migrated = await runMigrations({ databaseUrl });
  await migrated.close();

  const client = createClient({ url: databaseUrl, authToken: "notarealtoken" });
  await client.execute("PRAGMA journal_mode = WAL");
  await client.execute("PRAGMA synchronous = OFF");
  await client.execute("DELETE FROM snapshot_cache");
  await client.execute("DELETE FROM price_history_daily");
  await client.execute("DELETE FROM tomorrow_prices");
  await client.execute("DELETE FROM current_prices");
  await client.execute("DELETE FROM prices");
  await client.execute("DELETE FROM stations");

  const stations = [];
  let stationId = 1;
  for (const plan of STATE_PLAN) {
    for (let i = 0; i < plan.stations; i += 1) {
      const code = `${plan.state}${String(i + 1).padStart(5, "0")}`;
      stations.push({
        id: stationId,
        code,
        state: plan.state,
        lat: plan.lat + ((i % 50) - 25) * 0.01,
        lng: plan.lng + ((Math.floor(i / 50) % 50) - 25) * 0.01,
      });
      stationId += 1;
    }
  }

  await insertBatches(
    client,
    `INSERT INTO stations (
      id, name, state, address, code, brand, latitude, longitude,
      source, externalId, isActive, priceDelayHours
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    stations.map((station) => [
      station.id,
      `${station.state} Station ${station.id}`,
      station.state,
      `${station.id} Example St`,
      station.code,
      "Independent",
      station.lat,
      station.lng,
      "seed",
      station.code,
      1,
      0,
    ]),
  );

  const currentRows = [];
  for (const station of stations) {
    const fuelCount = station.id % 5 === 0 ? 4 : 3;
    for (let f = 0; f < fuelCount; f += 1) {
      const fuelType = FUEL_TYPES[f];
      const updatedDaysAgo = station.id % 10 === 0 ? station.id % 3 : 8 + (station.id % 40);
      currentRows.push([
        station.code,
        fuelType,
        160 + ((station.id + f * 7) % 40),
        station.state,
        isoDaysAgo(updatedDaysAgo),
        isoDaysAgo(updatedDaysAgo),
      ]);
    }
  }

  await insertBatches(
    client,
    `INSERT INTO current_prices (
      stationCode, fuelType, price, state, lastUpdatedRaw, lastUpdatedUTC
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    currentRows,
  );

  const historyRows = [];
  const observationsPerStationFuel = Math.max(
    1,
    Math.round(TARGET_HISTORY_ROWS / Math.max(currentRows.length, 1)),
  );
  for (const row of currentRows) {
    const [stationCode, fuelType, basePrice, state, , lastUpdatedUTC] = row;
    const lastDaysAgo = Math.max(
      0,
      Math.round((Date.now() - Date.parse(String(lastUpdatedUTC))) / 86_400_000),
    );
    for (let n = 0; n < observationsPerStationFuel; n += 1) {
      const daysAgo = lastDaysAgo + Math.floor((n * HISTORY_DAYS) / observationsPerStationFuel);
      const stamp = isoDaysAgo(daysAgo, 1 + (n % 12));
      historyRows.push([stationCode, fuelType, Number(basePrice) - (n % 5), state, stamp, stamp]);
      if (historyRows.length >= TARGET_HISTORY_ROWS) break;
    }
    if (historyRows.length >= TARGET_HISTORY_ROWS) break;
  }

  await insertBatches(
    client,
    `INSERT INTO prices (
      stationCode, fuelType, price, state, lastUpdatedRaw, lastUpdatedUTC
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    historyRows,
    250,
  );

  const dailyRows = [];
  const regionKeys = ["sydney", "nsw", "canberra", "act", "hobart", "tas"];
  for (const regionKey of regionKeys) {
    for (const fuelType of ["E10", "U91"]) {
      for (let day = 0; day < 90; day += 1) {
        const stamp = isoDaysAgo(day).slice(0, 10);
        dailyRows.push([regionKey, fuelType, stamp, 170, 172, 180, 188, 40, isoDaysAgo(0)]);
      }
    }
  }
  await insertBatches(
    client,
    `INSERT INTO price_history_daily (
      regionKey, fuelType, day, min, p10, median, p90, stationCount, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    dailyRows,
  );

  await client.execute({
    sql: `INSERT INTO snapshot_cache (key, etag, stationCount, payloadJson, updatedAt)
          VALUES (?, ?, ?, ?, ?)`,
    args: [
      "NSW",
      '"seed-nsw"',
      2100,
      JSON.stringify({ state: "NSW", stationCount: 2100, stations: [], updatedAt: isoDaysAgo(0) }),
      isoDaysAgo(0),
    ],
  });
  await client.execute({
    sql: `INSERT INTO snapshot_cache (key, etag, stationCount, payloadJson, updatedAt)
          VALUES (?, ?, ?, ?, ?)`,
    args: [
      "manifest",
      '"seed-manifest"',
      stations.length,
      JSON.stringify({
        stationCount: stations.length,
        updatedAt: isoDaysAgo(0),
        states: [],
      }),
      isoDaysAgo(0),
    ],
  });

  await client.execute("ANALYZE");

  const counts = {};
  for (const table of [
    "stations",
    "current_prices",
    "prices",
    "price_history_daily",
    "snapshot_cache",
  ]) {
    const result = await client.execute(`SELECT COUNT(*) AS count FROM ${table}`);
    counts[table] = Number(result.rows[0]?.count ?? 0);
  }

  client.close();
  return { databaseUrl, filePath, counts };
}

const isDirectRun =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  const databaseUrl = parseOut(process.argv.slice(2));
  const result = await seedProdVolumeDb({ databaseUrl });
  console.log(JSON.stringify(result, null, 2));
}
