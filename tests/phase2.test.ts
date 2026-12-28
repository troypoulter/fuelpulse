import { describe, expect, it } from "vitest";
import { applyDiscount, netPriceForStation } from "../lib/discounts";
import { octaneUpgradeHint } from "../lib/octane";
import { detectHikeWatch, cycleVerdict, fixtureCycleSeries } from "../lib/cycle";
import { compareBestNetSavings } from "../lib/best-sort";
import { stationMatchesFilters } from "../lib/station-filters";
import { formatTomorrowDelta, isWaTomorrowWindow } from "../lib/tomorrow";
import { buildSpotlight, suburbFromAddress } from "../lib/spotlight";
import { classifyRegion } from "../lib/regions";
import { priceVerdict, summariseHistory } from "../lib/verdict";
import { formatPriceAge } from "../lib/price-age";
import type { StateSnapshot } from "../lib/snapshot";

describe("true price discounts", () => {
  it("applies the best matching preset without stacking", () => {
    const priced = netPriceForStation(
      180,
      {
        enabled: true,
        presets: ["woolworths", "motoring"],
        customByBrand: {},
      },
      "EG Ampol",
      "EG Ampol Bondi",
    );
    expect(priced.net).toBe(176);
    expect(priced.saved).toBe(4);
  });

  it("applies a custom percent after cents", () => {
    expect(applyDiscount(200, { centsPerLitre: 4, percent: 10 })).toBe(176);
  });
});

describe("octane upgrade hints", () => {
  it("flags P98 when it is not dearer than P95", () => {
    expect(octaneUpgradeHint("P95", { P95: 198.4, P98: 198.4 })).toBe("98");
    expect(octaneUpgradeHint("P95", { P95: 198.4, P98: 207.3 })).toBeNull();
  });

  it("flags U91 when it is not dearer than E10", () => {
    expect(octaneUpgradeHint("E10", { E10: 182.6, U91: 182.0 })).toBe("U91");
  });
});

describe("cycle and hike watch", () => {
  it("detects a hike when enough stations jump above the median", () => {
    const previous = Array.from({ length: 20 }, () => 180);
    const current = previous.map((price, index) => (index < 4 ? 198 : 181));
    const hike = detectHikeWatch(current, previous);
    expect(hike.detected).toBe(true);
    expect(
      cycleVerdict(
        fixtureCycleSeries({ days: 30, median: 180, state: "NSW", fuelType: "E10" }),
        hike,
      ).label,
    ).toBe("Hike starting — fill today");
  });
});

describe("best net-savings sort", () => {
  it("prefers a slightly dearer nearby station when the trip fuel wipes out the saving", () => {
    const nearby = { priceCents: 182, distanceKm: 1 };
    const distant = { priceCents: 176, distanceKm: 18 };
    expect(compareBestNetSavings(nearby, distant, 50, 8)).toBeLessThan(0);
  });
});

describe("station filters", () => {
  it("keeps 24h stations and drops closed branded stations", () => {
    const seven = {
      brand: "7-Eleven",
      name: "Bondi Beach 7-Eleven",
      is24Hours: 1,
      openingHours: null,
      state: "NSW",
    };
    const ampol = {
      brand: "Ampol",
      name: "Ampol Bondi",
      is24Hours: 0,
      openingHours: JSON.stringify({ sat: { open: "06:00", close: "21:00" } }),
      state: "NSW",
    };
    expect(
      stationMatchesFilters(seven, { brands: ["seven-eleven"], openNow: false, only24h: true }),
    ).toBe(true);
    expect(
      stationMatchesFilters(ampol, { brands: ["seven-eleven"], openNow: false, only24h: false }),
    ).toBe(false);
    expect(
      stationMatchesFilters(
        ampol,
        { brands: [], openNow: true, only24h: false },
        new Date("2026-12-26T14:30:00Z"),
      ),
    ).toBe(false);
  });
});

describe("regions, verdicts, tomorrow prices, and spotlight", () => {
  it("classifies Sydney and regional NSW separately", () => {
    expect(classifyRegion(-33.8688, 151.2093, "NSW").key).toBe("sydney");
    expect(classifyRegion(-32.25, 148.6, "NSW").key).toBe("regional-nsw");
  });

  it("labels a price near the 90d low as a great price", () => {
    const series = Array.from({ length: 8 }, (_, index) => {
      const date = new Date("2026-12-26T00:00:00Z");
      date.setUTCDate(date.getUTCDate() - (7 - index));
      const latest = index === 7;
      return {
        date: date.toISOString().slice(0, 10),
        min: latest ? 168 : 170,
        p10: latest ? 171 : 172,
        median: latest ? 172.4 : 176,
        p90: latest ? 188 : 190,
        max: latest ? 191 : 194,
      };
    });
    const stats = summariseHistory(series);
    expect(stats).toBeTruthy();
    const verdict = priceVerdict({
      price: 172.4,
      stats: stats!,
      regionLabel: "Greater Sydney",
      fuelType: "E10",
      series,
    });
    expect(verdict.id).toBe("great");
    expect(verdict.label).toBe("Near low");
    expect(verdict.detail).toMatch(/30-day low|near the 30-day low/i);
  });

  it("returns an insufficient verdict when fewer than 7 history days exist", () => {
    const series = [
      { date: "2026-12-25", min: 170, p10: 172, median: 180, p90: 190, max: 194 },
      { date: "2026-12-26", min: 168, p10: 171, median: 172.4, p90: 188, max: 191 },
    ];
    const stats = summariseHistory(series);
    const verdict = priceVerdict({
      price: 172.4,
      stats: stats!,
      regionLabel: "Perth",
      fuelType: "U91",
      series,
    });
    expect(verdict.kind).toBe("insufficient");
    expect(verdict.label).toBe("Building history");
    expect(verdict.fillHint).toBe("Early data");
    expect(verdict.detail).toMatch(/Only 2 days of price history so far/);
  });

  it("formats WA tomorrow deltas", () => {
    expect(formatTomorrowDelta(170, 188)).toBe("Tomorrow +18c — fill today");
    expect(formatTomorrowDelta(170, 158)).toBe("Tomorrow -12c — wait");
    expect(isWaTomorrowWindow(new Date("2026-12-26T06:30:00Z"))).toBe(true);
  });

  it("builds a statewide spotlight from a snapshot", () => {
    const snapshot: StateSnapshot = {
      state: "NSW",
      etag: "x",
      stationCount: 2,
      updatedAt: "2026-12-26T00:00:00Z",
      stations: [
        {
          id: 1,
          code: "1001",
          name: "Bondi Beach 7-Eleven",
          brand: "7-Eleven",
          address: "Campbell Parade, Bondi Beach NSW 2026",
          state: "NSW",
          lat: -33.89,
          lng: 151.27,
          delay: 0,
          prices: { E10: 186.6 },
          updated: { E10: "2026-12-26T04:00:00Z" },
        },
        {
          id: 9,
          code: "1009",
          name: "Metro Newtown",
          brand: "Metro",
          address: "King St, Newtown NSW 2042",
          state: "NSW",
          lat: -33.9,
          lng: 151.18,
          delay: 0,
          prices: { E10: 174.0 },
          updated: { E10: "2026-12-26T04:00:00Z" },
        },
      ],
    };
    const spotlight = buildSpotlight(snapshot, "E10");
    expect(spotlight.cheapest[0]?.name).toBe("Metro Newtown");
    expect(spotlight.cheapestSevenEleven?.name).toBe("Bondi Beach 7-Eleven");
    expect(suburbFromAddress("King St, Newtown NSW 2042")).toBe("Newtown");
  });

  it("formats recent price age", () => {
    const now = new Date("2026-12-26T04:12:00Z");
    expect(formatPriceAge("2026-12-26T04:00:00Z", "NSW", now)).toBe("Updated 12m ago");
  });
});
