#!/usr/bin/env node
/**
 * Measure December hot-query rows_read against a local sqld HTTP endpoint.
 *
 * libsql file clients do not expose rows_read. sqld StmtResult does.
 *
 * Usage:
 *   node scripts/measure-turso-reads.mjs --sqld http://127.0.0.1:8089
 */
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

function incrementalSinceIso(now = new Date()) {
  const endDay = now.toISOString().slice(0, 10);
  const start = new Date(`${endDay}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 2);
  return `${start.toISOString().slice(0, 10)}T00:00:00.000Z`;
}

function hranaArgs(args) {
  return args.map((value) => {
    if (typeof value === "number") return { type: "integer", value: String(value) };
    return { type: "text", value: String(value) };
  });
}

function cellValue(cell) {
  if (cell == null) return null;
  if (typeof cell === "object" && "value" in cell) return cell.value;
  return cell;
}

async function executeSqld(baseUrl, sql, args = []) {
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/execute`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ stmt: { sql, args: hranaArgs(args) } }),
  });
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body?.message ?? `sqld HTTP ${response.status}`);
    error.code = body?.code;
    throw error;
  }
  return body.result;
}

function planText(result) {
  return result.rows.map((row) => String(cellValue(row[3]) ?? "")).join(" | ");
}

async function measureStatement(baseUrl, sql, args, runs = 5) {
  const rowsRead = [];
  let last;
  let usedSql = sql;
  for (let i = 0; i < runs; i += 1) {
    try {
      last = await executeSqld(baseUrl, usedSql, args);
    } catch (error) {
      if (error.code !== "RESPONSE_TOO_LARGE" || usedSql !== sql) throw error;
      usedSql = sql.replace(/^SELECT[\s\S]+FROM/i, "SELECT COUNT(*) FROM");
      last = await executeSqld(baseUrl, usedSql, args);
    }
    rowsRead.push(Number(last.rows_read ?? 0));
  }
  const plan = planText(await executeSqld(baseUrl, `EXPLAIN QUERY PLAN ${sql}`, args));
  const sorted = [...rowsRead].sort((a, b) => a - b);
  return {
    sql,
    measuredSql: usedSql,
    plan,
    rowsReadMedian: sorted[Math.floor(sorted.length / 2)],
    rowsReadMin: sorted[0],
    rowsReadMax: sorted[sorted.length - 1],
    rowsReadRuns: rowsRead,
    returnedRows: last.rows.length,
  };
}

async function measureCarryForward(baseUrl, states, since) {
  const placeholders = states.map(() => "?").join(",");
  const current = await executeSqld(
    baseUrl,
    `SELECT stationCode, fuelType, lastUpdatedUTC FROM current_prices WHERE state IN (${placeholders})`,
    states,
  );
  const previousSql = `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
    FROM prices
    WHERE stationCode = ? AND fuelType = ? AND lastUpdatedUTC < ?
    ORDER BY lastUpdatedUTC DESC
    LIMIT 1`;
  let lookups = 0;
  let rowsRead = 0;
  for (const row of current.rows) {
    const stationCode = String(cellValue(row[0]));
    const fuelType = String(cellValue(row[1]));
    const stamp = String(cellValue(row[2]));
    if (stamp < since) continue;
    const previous = await executeSqld(baseUrl, previousSql, [stationCode, fuelType, since]);
    lookups += 1;
    rowsRead += Number(previous.rows_read ?? 0);
  }
  return { lookups, rowsRead, currentPricesRowsRead: Number(current.rows_read ?? 0) };
}

const DECEMBER_CALLS = {
  q1: 930,
  q2: 7,
  q3: 2830,
  q4: 929,
  q5: 2682,
  q6: 904,
  q7: 2658,
};

export async function measureTursoReads(options = {}) {
  const sqldUrl = options.sqldUrl ?? "http://127.0.0.1:8089";
  const since90 = daysAgoIso(90);
  const since3 = incrementalSinceIso();

  const tables = {};
  for (const table of [
    "stations",
    "current_prices",
    "prices",
    "price_history_daily",
    "snapshot_cache",
  ]) {
    const result = await executeSqld(sqldUrl, `SELECT COUNT(*) FROM ${table}`);
    tables[table] = Number(cellValue(result.rows[0][0]) ?? 0);
  }

  const q1Before = await measureStatement(
    sqldUrl,
    `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
          FROM prices
          WHERE state IN (?,?,?) AND lastUpdatedUTC >= ?`,
    ["NSW", "ACT", "TAS", since90],
  );
  const q2Before = await measureStatement(
    sqldUrl,
    `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
          FROM prices
          WHERE state IN (?,?) AND lastUpdatedUTC >= ?`,
    ["NSW", "ACT", since90],
  );
  const q3 = await measureStatement(
    sqldUrl,
    `SELECT stationCode, fuelType, price, state, lastUpdatedRaw, lastUpdatedUTC, updatedAt
          FROM current_prices WHERE state = ?`,
    ["NSW"],
  );
  const q4 = await measureStatement(
    sqldUrl,
    `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
          FROM current_prices WHERE state IN (?,?,?)`,
    ["NSW", "ACT", "TAS"],
  );
  const q5 = await measureStatement(
    sqldUrl,
    `SELECT * FROM stations WHERE state = ? AND isActive = ?`,
    ["NSW", 1],
  );
  const q6 = await measureStatement(
    sqldUrl,
    `SELECT code, state, latitude, longitude FROM stations WHERE isActive = ? AND state IN (?,?,?)`,
    [1, "NSW", "ACT", "TAS"],
  );
  const q7 = await measureStatement(sqldUrl, `SELECT * FROM snapshot_cache WHERE key = ?`, ["NSW"]);

  const q1AfterWindow = await measureStatement(
    sqldUrl,
    `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
          FROM prices
          WHERE state IN (?,?,?) AND lastUpdatedUTC >= ?`,
    ["NSW", "ACT", "TAS", since3],
  );
  const q2AfterWindow = await measureStatement(
    sqldUrl,
    `SELECT stationCode, fuelType, price, lastUpdatedUTC, state
          FROM prices
          WHERE state IN (?,?) AND lastUpdatedUTC >= ?`,
    ["NSW", "ACT", since3],
  );
  const q1Carry = await measureCarryForward(sqldUrl, ["NSW", "ACT", "TAS"], since3);
  const q2Carry = await measureCarryForward(sqldUrl, ["NSW", "ACT"], since3);

  const queries = [
    {
      id: "q1",
      label: "prices history NSW/ACT/TAS",
      decemberCalls: DECEMBER_CALLS.q1,
      before: q1Before,
      afterRowsRead: q1AfterWindow.rowsReadMedian + q1Carry.rowsRead,
      after: { window: q1AfterWindow, carryForward: q1Carry },
    },
    {
      id: "q2",
      label: "prices history NSW/ACT",
      decemberCalls: DECEMBER_CALLS.q2,
      before: q2Before,
      afterRowsRead: q2AfterWindow.rowsReadMedian + q2Carry.rowsRead,
      after: { window: q2AfterWindow, carryForward: q2Carry },
    },
    {
      id: "q3",
      label: "current_prices by state",
      decemberCalls: DECEMBER_CALLS.q3,
      before: q3,
      afterRowsRead: q3.rowsReadMedian,
      after: q3,
    },
    {
      id: "q4",
      label: "current_prices NSW/ACT/TAS",
      decemberCalls: DECEMBER_CALLS.q4,
      before: q4,
      afterRowsRead: q4.rowsReadMedian,
      after: q4,
    },
    {
      id: "q5",
      label: "stations by state and isActive",
      decemberCalls: DECEMBER_CALLS.q5,
      before: q5,
      afterRowsRead: q5.rowsReadMedian,
      after: q5,
    },
    {
      id: "q6",
      label: "stations isActive NSW/ACT/TAS",
      decemberCalls: DECEMBER_CALLS.q6,
      before: q6,
      afterRowsRead: q6.rowsReadMedian,
      after: q6,
    },
    {
      id: "q7",
      label: "snapshot_cache by key",
      decemberCalls: DECEMBER_CALLS.q7,
      before: q7,
      afterRowsRead: q7.rowsReadMedian,
      after: q7,
    },
  ];

  const beforeMonthly = queries.reduce(
    (sum, query) => sum + query.before.rowsReadMedian * query.decemberCalls,
    0,
  );
  const afterMonthly = queries.reduce(
    (sum, query) => sum + query.afterRowsRead * query.decemberCalls,
    0,
  );

  return {
    sqldUrl,
    since90,
    since3,
    tables,
    queries,
    beforeMonthly,
    afterMonthly,
    tursoFreeCap: 500_000_000,
  };
}

const isDirectRun =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectRun) {
  const argv = process.argv.slice(2);
  const sqldUrl = parseArg(argv, "--sqld", "http://127.0.0.1:8089");
  const out = parseArg(argv, "--out", "");
  const report = await measureTursoReads({ sqldUrl });
  const json = JSON.stringify(report, null, 2);
  if (out) {
    await mkdir(dirname(resolve(out)), { recursive: true });
    await writeFile(out, json);
  }
  console.log(json);
}
