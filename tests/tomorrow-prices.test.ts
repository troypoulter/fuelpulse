import { createClient, type Client } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isActiveWaTomorrowDate,
  perthDateKey,
} from "../lib/tomorrow";
import {
  createIsolatedExampleDb,
  type IsolatedExampleDb,
} from "./helpers/isolated-example-db";

describe("WA tomorrow effective dates", () => {
  it("treats Perth calendar dates on or after today as active", () => {
    const now = new Date("2026-12-26T10:00:00+08:00");
    expect(perthDateKey(now)).toBe("2026-12-26");
    expect(isActiveWaTomorrowDate("2026-12-26", now)).toBe(true);
    expect(isActiveWaTomorrowDate("2026-12-27", now)).toBe(true);
    expect(isActiveWaTomorrowDate("2026-12-25", now)).toBe(false);
    expect(isActiveWaTomorrowDate("not-a-date", now)).toBe(false);
  });

  it("rolls the Perth date after UTC midnight that is still the previous evening in Perth", () => {
    const utcMorning = new Date("2026-12-26T16:30:00Z");
    expect(perthDateKey(utcMorning)).toBe("2026-12-27");
    expect(isActiveWaTomorrowDate("2026-12-26", utcMorning)).toBe(false);
    expect(isActiveWaTomorrowDate("2026-12-27", utcMorning)).toBe(true);
  });
});

describe("WA tomorrow persistence pruning", () => {
  let isolated: IsolatedExampleDb;
  let client: Client;
  let persist: typeof import("../lib/fuelApi/persist");

  beforeAll(async () => {
    isolated = await createIsolatedExampleDb();
    persist = await import("../lib/fuelApi/persist");
    client = createClient({
      url: isolated.url,
      authToken: "notarealtoken",
    });
  });

  afterAll(async () => {
    client.close();
    await isolated.cleanup();
  });

  it("prunes expired and withdrawn WA tomorrow rows during ingest", async () => {
    const station = await client.execute(
      "SELECT code FROM stations WHERE state = 'WA' AND isActive = 1 LIMIT 2",
    );
    const first = String(station.rows[0]?.code ?? "");
    const second = String(station.rows[1]?.code ?? first);
    expect(first).toBeTruthy();

    await client.execute({
      sql: `INSERT INTO tomorrow_prices (stationCode, fuelType, price, state, effectiveDate, lastUpdatedUTC)
            VALUES (?, 'U91', 199.9, 'WA', '2020-01-01', '2020-01-01T00:00:00.000Z')
            ON CONFLICT(stationCode, fuelType) DO UPDATE SET
              price = excluded.price,
              effectiveDate = excluded.effectiveDate`,
      args: [first],
    });
    if (second !== first) {
      await client.execute({
        sql: `INSERT INTO tomorrow_prices (stationCode, fuelType, price, state, effectiveDate, lastUpdatedUTC)
              VALUES (?, 'U91', 188.8, 'WA', ?, '2026-12-26T00:00:00.000Z')
              ON CONFLICT(stationCode, fuelType) DO UPDATE SET
                price = excluded.price,
                effectiveDate = excluded.effectiveDate`,
        args: [second, perthDateKey()],
      });
    }

    await persist.persistFeed({
      source: "wa_fuelwatch",
      stations: [],
      prices: [],
      tomorrowPrices: [
        {
          stationCode: first,
          fuelType: "U91",
          price: 176.5,
          state: "WA",
          lastUpdatedRaw: perthDateKey(new Date(Date.now() + 24 * 60 * 60 * 1000)),
          lastUpdatedUTC: new Date().toISOString(),
        },
      ],
    });

    const remaining = await client.execute(
      "SELECT stationCode, fuelType, effectiveDate, price FROM tomorrow_prices WHERE state = 'WA'",
    );
    const expired = remaining.rows.filter(
      (row) => String(row.effectiveDate) < perthDateKey(),
    );
    expect(expired).toHaveLength(0);
    expect(
      remaining.rows.some(
        (row) => String(row.stationCode) === first && Number(row.price) === 176.5,
      ),
    ).toBe(true);
    if (second !== first) {
      expect(
        remaining.rows.some((row) => String(row.stationCode) === second),
      ).toBe(false);
    }
  });
});
