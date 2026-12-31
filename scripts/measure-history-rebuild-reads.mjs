#!/usr/bin/env node
/**
 * Run rebuildPriceHistory against a local DB and count SELECT statements.
 * Pair with seed-prod-volume-db.mjs.
 *
 *   DATABASE_URL=file:./tmp/fuelpulse-prod-volume.db node --import tsx scripts/measure-history-rebuild-reads.mjs
 */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

process.env.SKIP_ENV_VALIDATION = "true";
process.env.DATABASE_AUTH_TOKEN ??= "notarealtoken";
process.env.DATABASE_URL ??= "file:./tmp/fuelpulse-prod-volume.db";
process.env.LAST_GOOD_CACHE_DIR ??= "./tmp/last-good-measure";

const { client } = await import("../lib/db/index.ts");
const history = await import("../lib/history.ts");

const selects = [];
const original = client.execute.bind(client);
const originalBatch = client.batch.bind(client);
client.execute = async (stmtOrSql, args) => {
  const sql = typeof stmtOrSql === "string" ? stmtOrSql : stmtOrSql.sql;
  const bound = typeof stmtOrSql === "string" ? args : stmtOrSql.args;
  const result = await original(stmtOrSql, args);
  if (/^\s*select/i.test(sql)) {
    selects.push({
      sql: sql.replace(/\s+/g, " ").trim(),
      args: bound ?? [],
      rows: result.rows.length,
    });
  }
  return result;
};
client.batch = async (stmts, mode) => {
  const results = await originalBatch(stmts, mode);
  for (let i = 0; i < stmts.length; i += 1) {
    const stmt = stmts[i];
    const sql = typeof stmt === "string" ? stmt : stmt.sql;
    if (/^\s*select/i.test(sql)) {
      selects.push({
        sql: sql.replace(/\s+/g, " ").trim(),
        args: typeof stmt === "string" ? [] : (stmt.args ?? []),
        rows: results[i]?.rows.length ?? 0,
      });
    }
  }
  return results;
};

const started = Date.now();
const result = await history.rebuildPriceHistory({ states: ["NSW", "ACT", "TAS"] });
const elapsedMs = Date.now() - started;

const historySelects = selects.filter((row) => /from ["']?prices["']?/i.test(row.sql));
const report = {
  mode: result.mode,
  writtenRows: result.rows,
  elapsedMs,
  selectCount: selects.length,
  historySelectCount: historySelects.length,
  historyRowsReturned: historySelects.reduce((sum, row) => sum + row.rows, 0),
  historyRangeRows: historySelects
    .filter((row) => /lastUpdatedUTC" >= \?/i.test(row.sql))
    .reduce((sum, row) => sum + row.rows, 0),
  previousPriceLookups: historySelects.filter((row) => /LIMIT 1/i.test(row.sql)).length,
};

console.log(JSON.stringify(report, null, 2));
client.close();

void pathToFileURL;
void resolve;
