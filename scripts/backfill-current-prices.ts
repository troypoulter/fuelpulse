/**
 * Idempotent chunked backfill of current_prices from prices history.
 *
 * Use this if a single INSERT ... SELECT on the ~430 MB Turso database
 * times out. Safe to re-run: existing current_prices rows are left alone
 * unless --refresh is passed, in which case the latest history row wins.
 *
 *   npx tsx scripts/backfill-current-prices.ts
 *   npx tsx scripts/backfill-current-prices.ts --refresh
 */
import { createClient, type Client } from "@libsql/client";

const CHUNK_SIZE = 200;

function readFlag(name: string): boolean {
  return process.argv.includes(name);
}

async function backfillExternalIds(client: Client) {
  await client.execute(`
    UPDATE stations
    SET externalId = code
    WHERE externalId IS NULL
  `);
}

async function listStationCodes(client: Client): Promise<string[]> {
  const result = await client.execute(
    "SELECT code FROM stations ORDER BY code",
  );
  return result.rows.map((row) => String(row.code));
}

async function backfillChunk(
  client: Client,
  codes: string[],
  refresh: boolean,
) {
  if (codes.length === 0) {
    return 0;
  }

  const placeholders = codes.map(() => "?").join(", ");
  const conflictSql = refresh
    ? `ON CONFLICT(stationCode, fuelType) DO UPDATE SET
        price = excluded.price,
        state = excluded.state,
        lastUpdatedRaw = excluded.lastUpdatedRaw,
        lastUpdatedUTC = excluded.lastUpdatedUTC,
        updatedAt = CURRENT_TIMESTAMP`
    : "ON CONFLICT(stationCode, fuelType) DO NOTHING";

  const result = await client.execute({
    sql: `
      INSERT INTO current_prices (
        stationCode, fuelType, price, state, lastUpdatedRaw, lastUpdatedUTC, updatedAt
      )
      SELECT
        p.stationCode,
        p.fuelType,
        p.price,
        p.state,
        p.lastUpdatedRaw,
        p.lastUpdatedUTC,
        CURRENT_TIMESTAMP
      FROM prices p
      INNER JOIN (
        SELECT stationCode, fuelType, MAX(id) AS maxId
        FROM prices
        WHERE stationCode IN (${placeholders})
        GROUP BY stationCode, fuelType
      ) latest
        ON p.id = latest.maxId
      ${conflictSql}
    `,
    args: codes,
  });

  return Number(result.rowsAffected ?? 0);
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL ?? "file:./fuelpulse_example.db";
  const authToken = process.env.DATABASE_AUTH_TOKEN;
  const refresh = readFlag("--refresh");

  const client = createClient({
    url: databaseUrl,
    authToken: authToken || undefined,
  });

  await backfillExternalIds(client);
  const codes = await listStationCodes(client);
  let written = 0;

  for (let i = 0; i < codes.length; i += CHUNK_SIZE) {
    const chunk = codes.slice(i, i + CHUNK_SIZE);
    written += await backfillChunk(client, chunk, refresh);
    console.log(
      `Backfilled stations ${i + 1}-${Math.min(i + CHUNK_SIZE, codes.length)} of ${codes.length}`,
    );
  }

  const count = await client.execute(
    "SELECT COUNT(*) AS count FROM current_prices",
  );
  console.log(
    `current_prices backfill complete. rowsAffected=${written} total=${count.rows[0]?.count ?? 0}`,
  );
  await client.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
