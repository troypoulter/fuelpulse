import type { Page } from "@playwright/test";
import type { PriceCyclePoint } from "../../lib/price-cycle";
import {
  cycleFillVerdict,
  priceVerdict,
  summariseHistory,
} from "../../lib/verdict";

const DAY_MS = 24 * 60 * 60 * 1000;
const BONDI = { lat: -33.8930404, lng: 151.2765367 };

export const FRESH_STATION_NAME = "Fresh Bondi Ampol";
export const STALE_STATION_NAME = "Stale Cheap Servo";
export const MIXED_STATION_NAME = "Mixed Age Metro";

function isoDaysAgo(days: number, now = new Date()) {
  return new Date(now.getTime() - days * DAY_MS)
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
}

function utcDay(offsetFromEnd: number, now = new Date()) {
  const date = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  date.setUTCDate(date.getUTCDate() - offsetFromEnd);
  return date.toISOString().slice(0, 10);
}

function point(date: string, median: number, spread = 4): PriceCyclePoint {
  return {
    date,
    median,
    min: median - spread,
    max: median + spread,
    p10: median - 1.5,
    p90: median + 1.5,
  };
}

export function risingPetrolSeries(now = new Date()): PriceCyclePoint[] {
  const points: PriceCyclePoint[] = [];
  for (let offset = 89; offset >= 0; offset -= 1) {
    let median = 214;
    if (offset > 25) median = 228;
    if (offset <= 25 && offset > 14) median = 198;
    if (offset <= 14 && offset > 7) median = 188.2;
    if (offset <= 7) {
      median = 188.2 + ((196.4 - 188.2) * (7 - offset)) / 7;
    }
    points.push(point(utcDay(offset, now), Math.round(median * 10) / 10));
  }
  return points;
}

export function steadyDieselSeries(now = new Date()): PriceCyclePoint[] {
  return Array.from({ length: 90 }, (_, index) =>
    point(utcDay(89 - index, now), 178.2 + ((index % 3) - 1) * 0.2),
  );
}

export function steadyLpgSeries(now = new Date()): PriceCyclePoint[] {
  return Array.from({ length: 90 }, (_, index) =>
    point(utcDay(89 - index, now), 97.4 + ((index % 3) - 1) * 0.1, 2),
  );
}

function seriesForFuel(fuelType: string, now = new Date()) {
  if (fuelType === "DL" || fuelType === "PDL") return steadyDieselSeries(now);
  if (fuelType === "LPG") return steadyLpgSeries(now);
  return risingPetrolSeries(now);
}

function defaultPrice(fuelType: string) {
  if (fuelType === "DL") return 178.4;
  if (fuelType === "PDL") return 186.1;
  if (fuelType === "LPG") return 97.2;
  if (fuelType === "U91") return 199.4;
  if (fuelType === "P95") return 209.8;
  if (fuelType === "P98") return 219.6;
  return 196.4;
}

export function honestySnapshot(now = new Date()) {
  const fresh = isoDaysAgo(1, now);
  const aging = isoDaysAgo(5, now);
  const stale = isoDaysAgo(10, now);
  const stations = [
    {
      id: 9101,
      code: "9101",
      name: FRESH_STATION_NAME,
      brand: "Ampol",
      address: "120 Campbell Parade, Bondi Beach NSW 2026",
      state: "NSW",
      lat: BONDI.lat,
      lng: BONDI.lng,
      delay: 0,
      hours: "Open 24 hours",
      h24: 1 as const,
      prices: {
        E10: 196.4,
        U91: 199.4,
        P95: 209.8,
        P98: 219.6,
        DL: 178.4,
        PDL: 186.1,
        LPG: 97.2,
      },
      updated: {
        E10: fresh,
        U91: aging,
        P95: fresh,
        P98: fresh,
        DL: fresh,
        PDL: fresh,
        LPG: fresh,
      },
    },
    {
      id: 9102,
      code: "9102",
      name: STALE_STATION_NAME,
      brand: "BP",
      address: "88 Hall Street, Bondi Beach NSW 2026",
      state: "NSW",
      lat: BONDI.lat + 0.004,
      lng: BONDI.lng + 0.003,
      delay: 0,
      prices: {
        E10: 189.9,
        U91: 193.2,
        P95: 204.1,
        P98: 214.4,
        DL: 174.8,
        PDL: 182.2,
        LPG: 94.6,
      },
      updated: {
        E10: stale,
        U91: stale,
        P95: stale,
        P98: stale,
        DL: stale,
        PDL: stale,
        LPG: stale,
      },
    },
    {
      id: 9103,
      code: "9103",
      name: MIXED_STATION_NAME,
      brand: "Metro",
      address: "15 Gould Street, Bondi Beach NSW 2026",
      state: "NSW",
      lat: BONDI.lat - 0.003,
      lng: BONDI.lng - 0.002,
      delay: 0,
      prices: {
        E10: 198.1,
        U91: 201.5,
        DL: 179.6,
        LPG: 98.1,
      },
      updated: {
        E10: fresh,
        U91: stale,
        DL: aging,
        LPG: fresh,
      },
    },
  ];

  return {
    state: "NSW" as const,
    etag: '"honesty-nsw"',
    stationCount: stations.length,
    updatedAt: now.toISOString(),
    stations,
  };
}

function trendsPayload(options: {
  fuelType: string;
  days: number;
  price: number | null;
  now?: Date;
}) {
  const now = options.now ?? new Date();
  const series = seriesForFuel(options.fuelType, now).slice(
    options.days === 30 ? -30 : -90,
  );
  const statsRaw = summariseHistory(series);
  const stats = statsRaw
    ? {
        low: Math.round(statsRaw.low * 10) / 10,
        average: Math.round(statsRaw.average * 10) / 10,
        high: Math.round(statsRaw.high * 10) / 10,
      }
    : null;
  const comparePrice = options.price ?? defaultPrice(options.fuelType);
  const verdict =
    statsRaw && comparePrice != null
      ? priceVerdict({
          price: comparePrice,
          stats: statsRaw,
          regionLabel: "Greater Sydney",
          days: options.days,
          series,
          fuelType: options.fuelType,
        })
      : null;

  return {
    state: "NSW",
    region: "sydney",
    regionLabel: "Greater Sydney",
    fuelType: options.fuelType,
    days: options.days,
    series: series.map((entry) => ({
      date: entry.date ?? utcDay(0, now),
      min: entry.min,
      p10: entry.p10 ?? entry.min,
      median: entry.median,
      p90: entry.p90 ?? entry.max,
      max: entry.max,
      stationCount: 12,
    })),
    stats,
    verdict,
    cycle: cycleFillVerdict(statsRaw, "Greater Sydney", {
      series,
      fuelType: options.fuelType,
      price: comparePrice,
    }),
    fallback: false,
    source: "history" as const,
    updatedAt: now.toISOString(),
  };
}

export async function installHonestyFixtures(page: Page) {
  const snapshot = honestySnapshot();
  await page.addInitScript(() => {
    window.localStorage.clear();
  });

  await page.route("**/api/snapshot**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/manifest")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          stationCount: snapshot.stationCount,
          updatedAt: snapshot.updatedAt,
          states: [
            {
              state: "NSW",
              stationCount: snapshot.stationCount,
              etag: snapshot.etag,
              updatedAt: snapshot.updatedAt,
            },
          ],
        }),
      });
      return;
    }
    if ((url.searchParams.get("state") ?? "NSW") === "NSW") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(snapshot),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        state: url.searchParams.get("state") ?? "ACT",
        etag: '"empty"',
        stationCount: 0,
        updatedAt: snapshot.updatedAt,
        stations: [],
      }),
    });
  });

  await page.route("**/api/trends**", async (route) => {
    const url = new URL(route.request().url());
    const fuelType = (url.searchParams.get("fuelType") ?? "E10").toUpperCase();
    if (url.searchParams.get("regions") === "1") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          fuelType,
          regions: [{ key: "sydney", label: "Greater Sydney", state: "NSW" }],
        }),
      });
      return;
    }
    const days = url.searchParams.get("days") === "30" ? 30 : 90;
    const priceRaw = url.searchParams.get("price");
    const price = priceRaw ? Number.parseFloat(priceRaw) : null;
    const payload = trendsPayload({
      fuelType,
      days,
      price: Number.isFinite(price) ? price : null,
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });
}
