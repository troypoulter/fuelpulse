import { createHash } from "node:crypto";
import { createClient } from "@libsql/client";
import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  configureSqliteClient,
  executeWithBusyRetry,
  runMigrations,
} from "./migrate.mjs";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
export const defaultExampleDbPath = join(packageRoot, "fuelpulse_example.db");
export const defaultE2eDbPath = join(packageRoot, "fuelpulse_e2e.db");

const DAY_MS = 24 * 60 * 60 * 1000;

export const FRESHNESS_TIERS = {
  fresh: 1 * DAY_MS,
  aging: 5 * DAY_MS,
  stale: 10 * DAY_MS,
  expired: 40 * DAY_MS,
};

function pad(value) {
  return String(value).padStart(2, "0");
}

export function formatLastUpdatedRaw(date) {
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

export function isoUtc(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function addUtcDays(day, delta) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function stampForAge(now, ageMs) {
  return new Date(now.getTime() - ageMs);
}

async function tableExists(client, name) {
  const result = await executeWithBusyRetry(client, {
    sql: "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    args: [name],
  });
  return result.rows.length > 0;
}

async function shiftPriceHistory(client, now) {
  if (!(await tableExists(client, "prices"))) return;

  const latest = await executeWithBusyRetry(
    client,
    "SELECT MAX(lastUpdatedUTC) AS stamp FROM prices",
  );
  const latestStamp = latest.rows[0]?.stamp
    ? Date.parse(String(latest.rows[0].stamp))
    : Number.NaN;
  if (!Number.isFinite(latestStamp)) return;

  const targetLatest = now.getTime() - FRESHNESS_TIERS.fresh;
  const deltaMs = targetLatest - latestStamp;
  if (deltaMs === 0) return;

  const rows = await executeWithBusyRetry(
    client,
    "SELECT id, lastUpdatedUTC FROM prices",
  );
  for (const row of rows.rows) {
    const parsed = Date.parse(String(row.lastUpdatedUTC));
    if (!Number.isFinite(parsed)) continue;
    const next = new Date(parsed + deltaMs);
    await executeWithBusyRetry(client, {
      sql: "UPDATE prices SET lastUpdatedUTC = ?, lastUpdatedRaw = ? WHERE id = ?",
      args: [isoUtc(next), formatLastUpdatedRaw(next), row.id],
    });
  }
}

async function applyCurrentPriceTiers(client, now) {
  if (!(await tableExists(client, "stations"))) return;
  if (!(await tableExists(client, "current_prices"))) return;

  // Keep live station prices inside the <3d fresh tier so existing map/search
  // journeys stay populated. Aging, stale, and expired coverage lives in history.
  const stamp = stampForAge(now, FRESHNESS_TIERS.fresh);
  await executeWithBusyRetry(client, {
    sql: "UPDATE current_prices SET lastUpdatedUTC = ?, lastUpdatedRaw = ?",
    args: [isoUtc(stamp), formatLastUpdatedRaw(stamp)],
  });

  // Keep map E10 journeys fresh, but age U91 so station sheets can show mixed-age fuels.
  const agingStamp = stampForAge(now, FRESHNESS_TIERS.aging);
  await executeWithBusyRetry(client, {
    sql: "UPDATE current_prices SET lastUpdatedUTC = ?, lastUpdatedRaw = ? WHERE fuelType = ?",
    args: [isoUtc(agingStamp), formatLastUpdatedRaw(agingStamp), "U91"],
  });
}

async function insertTierHistoryRows(client, now) {
  if (!(await tableExists(client, "current_prices"))) return;
  if (!(await tableExists(client, "prices"))) return;

  const current = await executeWithBusyRetry(
    client,
    "SELECT stationCode, fuelType, price, state FROM current_prices",
  );

  for (const tier of ["aging", "stale", "expired"]) {
    const stamp = stampForAge(now, FRESHNESS_TIERS[tier]);
    const iso = isoUtc(stamp);
    const raw = formatLastUpdatedRaw(stamp);
    for (const row of current.rows) {
      await executeWithBusyRetry(client, {
        sql: `INSERT OR IGNORE INTO prices (
          stationCode, fuelType, price, state, lastUpdatedRaw, lastUpdatedUTC
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        args: [row.stationCode, row.fuelType, row.price, row.state, raw, iso],
      });
    }
  }
}

async function shiftDailyHistory(client, now) {
  if (!(await tableExists(client, "price_history_daily"))) return;

  const latest = await executeWithBusyRetry(
    client,
    "SELECT MAX(day) AS day FROM price_history_daily",
  );
  const latestDay = latest.rows[0]?.day ? String(latest.rows[0].day) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(latestDay)) return;

  const today = now.toISOString().slice(0, 10);
  const latestMs = Date.parse(`${latestDay}T00:00:00Z`);
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const deltaDays = Math.round((todayMs - latestMs) / DAY_MS);
  if (deltaDays === 0) {
    await executeWithBusyRetry(client, {
      sql: "UPDATE price_history_daily SET updatedAt = ?",
      args: [now.toISOString()],
    });
    return;
  }

  const rows = await executeWithBusyRetry(
    client,
    "SELECT regionKey, fuelType, day FROM price_history_daily",
  );

  // Two-phase rewrite avoids PRIMARY KEY collisions while days slide forward or back.
  for (const row of rows.rows) {
    await executeWithBusyRetry(client, {
      sql: "UPDATE price_history_daily SET day = ? WHERE regionKey = ? AND fuelType = ? AND day = ?",
      args: [`tmp-${row.day}`, row.regionKey, row.fuelType, row.day],
    });
  }
  for (const row of rows.rows) {
    await executeWithBusyRetry(client, {
      sql: "UPDATE price_history_daily SET day = ?, updatedAt = ? WHERE regionKey = ? AND fuelType = ? AND day = ?",
      args: [
        addUtcDays(String(row.day), deltaDays),
        now.toISOString(),
        row.regionKey,
        row.fuelType,
        `tmp-${row.day}`,
      ],
    });
  }
}

async function refreshTomorrowPrices(client, now) {
  if (!(await tableExists(client, "tomorrow_prices"))) return;
  const tomorrow = new Date(now.getTime() + DAY_MS).toISOString().slice(0, 10);
  await executeWithBusyRetry(client, {
    sql: "UPDATE tomorrow_prices SET effectiveDate = ?, lastUpdatedUTC = ?",
    args: [tomorrow, isoUtc(now)],
  });
}

function snapshotEtag(payloadJson) {
  return `"${createHash("sha1").update(payloadJson).digest("hex")}"`;
}

async function refreshSnapshotCache(client, now) {
  if (!(await tableExists(client, "snapshot_cache"))) return;
  if (!(await tableExists(client, "current_prices"))) return;

  const current = await executeWithBusyRetry(
    client,
    "SELECT stationCode, fuelType, lastUpdatedUTC FROM current_prices",
  );
  const stamps = new Map();
  for (const row of current.rows) {
    const key = String(row.stationCode);
    const list = stamps.get(key) ?? {};
    list[String(row.fuelType)] = String(row.lastUpdatedUTC);
    stamps.set(key, list);
  }

  const caches = await executeWithBusyRetry(
    client,
    "SELECT key, payloadJson FROM snapshot_cache",
  );

  for (const row of caches.rows) {
    const key = String(row.key);
    let payload;
    try {
      payload = JSON.parse(String(row.payloadJson));
    } catch {
      continue;
    }

    payload.updatedAt = now.toISOString();
    if (Array.isArray(payload.stations)) {
      for (const station of payload.stations) {
        const nextUpdated = stamps.get(String(station.code));
        if (!nextUpdated || !station.updated) continue;
        for (const fuelType of Object.keys(station.updated)) {
          if (nextUpdated[fuelType]) {
            station.updated[fuelType] = nextUpdated[fuelType];
          }
        }
      }
      payload.stationCount = payload.stations.length;
    }

    const payloadJson = JSON.stringify(payload);
    const etag = snapshotEtag(payloadJson);
    await executeWithBusyRetry(client, {
      sql: "UPDATE snapshot_cache SET payloadJson = ?, etag = ?, updatedAt = ? WHERE key = ?",
      args: [payloadJson, etag, now.toISOString(), key],
    });
  }
}

export async function refreshExampleDatabase(options = {}) {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  const now = options.now instanceof Date ? options.now : new Date();

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to refresh the example database");
  }

  const client = createClient({
    url: databaseUrl,
    authToken: options.databaseAuthToken || undefined,
  });

  try {
    await configureSqliteClient(client, databaseUrl);
    await shiftPriceHistory(client, now);
    await applyCurrentPriceTiers(client, now);
    await insertTierHistoryRows(client, now);
    await shiftDailyHistory(client, now);
    await refreshTomorrowPrices(client, now);
    await refreshSnapshotCache(client, now);
  } finally {
    await client.close();
  }
}

export async function prepareExampleDatabase(options = {}) {
  const sourcePath = options.sourcePath ?? defaultExampleDbPath;
  const destPath = options.destPath ?? defaultE2eDbPath;
  const now = options.now instanceof Date ? options.now : new Date();

  await mkdir(dirname(destPath), { recursive: true });
  await copyFile(sourcePath, destPath);

  const databaseUrl = `file:${destPath}`;
  const migrated = await runMigrations({ databaseUrl });
  await migrated.close();
  await refreshExampleDatabase({ databaseUrl, now });
  return { databaseUrl, destPath };
}

async function main() {
  const destPath = process.env.FUELPULSE_E2E_DB_PATH
    ? resolve(process.env.FUELPULSE_E2E_DB_PATH)
    : defaultE2eDbPath;
  const prepared = await prepareExampleDatabase({ destPath });
  console.log(`Prepared relative-date E2E database at ${prepared.destPath}`);
}

const isCli =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isCli) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
