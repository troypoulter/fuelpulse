#!/usr/bin/env node
/**
 * Measure FuelPulse hot-query rows read on a local SQLite/libsql file.
 *
 * Local libsql does not expose Turso rows_read, so this script reports:
 * - EXPLAIN QUERY PLAN
 * - rows returned
 * - matching-row COUNT(*) for the same WHERE clause
 * - table cardinality
 * - estimated rows read: SCAN => table rows, SEARCH => matching rows
 *
 * Usage:
 *   node scripts/measure-turso-reads.mjs --db file:./tmp/fuelpulse-prod-volume.db
 */
import { createClient } from "@libsql/client";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function parseArg(argv, name, fallback) {
  const idx = argv.indexOf(name);
  if (idx >= 0 && argv[idx + 1]) return argv[idx + 1];
  return fallback;
}

function daysAgoIso(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString();
}

function planText(rows) {
  return rows.map((row) => String(row.detail ?? row[3] ?? "")).join(" | ");
}

function estimateRowsRead(plan, tableRows, matchingRows, returnedRows) {
  const scan = /\bSCAN\b/i.test(plan) && !/\bSEARCH\b/i.test(plan);
  if (scan) return tableRows;
  if (/\bSEARCH\b/i.test(plan)) return matchingRows;
  return Math.max(matchingRows, returnedRows);
}

const QUERIES = [
  {
    id: "q1",
    label: "prices history NSW/ACT/TAS 90d",
    sql: `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
          FROM prices
          WHERE state IN (?,?,?) AND lastUpdatedUTC >= ?`,
    args: () => ["NSW", "ACT", "TAS", daysAgoIso(90)],
    countSql: `SELECT COUNT(*) AS count FROM prices WHERE state IN (?,?,?) AND lastUpdatedUTC >= ?`,
    table: "prices",
  },
  {
    id: "q1_incremental",
    label: "prices history NSW/ACT/TAS 3d incremental window",
    sql: `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
          FROM prices
          WHERE state IN (?,?,?) AND lastUpdatedUTC >= ?`,
    args: () => ["NSW", "ACT", "TAS", daysAgoIso(3)],
    countSql: `SELECT COUNT(*) AS count FROM prices WHERE state IN (?,?,?) AND lastUpdatedUTC >= ?`,
    table: "prices",
  },
  {
    id: "q2",
    label: "prices history two-state 90d",
    sql: `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
          FROM prices
          WHERE state IN (?,?) AND lastUpdatedUTC >= ?`,
    args: () => ["NSW", "ACT", daysAgoIso(90)],
    countSql: `SELECT COUNT(*) AS count FROM prices WHERE state IN (?,?) AND lastUpdatedUTC >= ?`,
    table: "prices",
  },
  {
    id: "q3",
    label: "current_prices by state",
    sql: `SELECT stationCode, fuelType, price, state, lastUpdatedRaw, lastUpdatedUTC, updatedAt
          FROM current_prices WHERE state = ?`,
    args: () => ["NSW"],
    countSql: `SELECT COUNT(*) AS count FROM current_prices WHERE state = ?`,
    table: "current_prices",
  },
  {
    id: "q4",
    label: "current_prices NSW/ACT/TAS",
    sql: `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
          FROM current_prices WHERE state IN (?,?,?)`,
    args: () => ["NSW", "ACT", "TAS"],
    countSql: `SELECT COUNT(*) AS count FROM current_prices WHERE state IN (?,?,?)`,
    table: "current_prices",
  },
  {
    id: "q5",
    label: "stations by state and isActive",
    sql: `SELECT * FROM stations WHERE state = ? AND isActive = ?`,
    args: () => ["NSW", 1],
    countSql: `SELECT COUNT(*) AS count FROM stations WHERE state = ? AND isActive = ?`,
    table: "stations",
  },
  {
    id: "q6",
    label: "active station coords NSW/ACT/TAS",
    sql: `SELECT code, state, latitude, longitude FROM stations WHERE isActive = ? AND state IN (?,?,?)`,
    args: () => [1, "NSW", "ACT", "TAS"],
    countSql: `SELECT COUNT(*) AS count FROM stations WHERE isActive = ? AND state IN (?,?,?)`,
    table: "stations",
  },
  {
    id: "q7",
    label: "snapshot_cache lookup by key",
    sql: `SELECT * FROM snapshot_cache WHERE key = ?`,
    args: () => ["NSW"],
    countSql: `SELECT COUNT(*) AS count FROM snapshot_cache WHERE key = ?`,
    table: "snapshot_cache",
  },
];

export async function measureTursoReads(options = {}) {
  const databaseUrl = options.databaseUrl ?? "file:./tmp/fuelpulse-prod-volume.db";
  const client = createClient({ url: databaseUrl, authToken: "notarealtoken" });

  const tables = {};
  for (const table of [
    "stations",
    "current_prices",
    "prices",
    "price_history_daily",
    "snapshot_cache",
  ]) {
    const result = await client.execute(`SELECT COUNT(*) AS count FROM ${table}`);
    tables[table] = Number(result.rows[0]?.count ?? 0);
  }

  const queries = [];
  for (const query of QUERIES) {
    const args = query.args();
    const planRows = await client.execute({
      sql: `EXPLAIN QUERY PLAN ${query.sql}`,
      args,
    });
    const plan = planText(planRows.rows);
    const started = Date.now();
    const result = await client.execute({ sql: query.sql, args });
    const elapsedMs = Date.now() - started;
    const countResult = await client.execute({ sql: query.countSql, args });
    const matchingRows = Number(countResult.rows[0]?.count ?? 0);
    const returnedRows = result.rows.length;
    const tableRows = tables[query.table] ?? 0;
    queries.push({
      id: query.id,
      label: query.label,
      plan,
      returnedRows,
      matchingRows,
      tableRows,
      estimatedRowsRead: estimateRowsRead(plan, tableRows, matchingRows, returnedRows),
      elapsedMs,
      resultKeys: Object.keys(result),
    });
  }

  client.close();
  return { databaseUrl, tables, queries };
}

const isDirectRun =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  const argv = process.argv.slice(2);
  const databaseUrl = parseArg(argv, "--db", "file:./tmp/fuelpulse-prod-volume.db");
  const out = parseArg(argv, "--out", "");
  const report = await measureTursoReads({ databaseUrl });
  const json = JSON.stringify(report, null, 2);
  if (out) {
    await mkdir(dirname(resolve(out)), { recursive: true });
    await writeFile(out, json);
  }
  console.log(json);
}
