import { describe, expect, it } from "vitest";
import {
  filterRepresentativeHistory,
  MIN_REPRESENTATIVE_HISTORY_DAYS,
  representativeStationFloor,
} from "../lib/history-quality";
import { buyingAdvice, type PriceCyclePoint } from "../lib/price-cycle";
import { cycleFillVerdict, priceVerdict, summariseHistory } from "../lib/verdict";

function day(offsetFromEnd: number, end = "2026-12-26"): string {
  const date = new Date(`${end}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - offsetFromEnd);
  return date.toISOString().slice(0, 10);
}

function point(
  date: string,
  median: number,
  stationCount: number,
): PriceCyclePoint & { stationCount: number; date: string } {
  return {
    date,
    median,
    min: median - 4,
    max: median + 4,
    p10: median - 1.5,
    p90: median + 1.5,
    stationCount,
  };
}

describe("representative regional history", () => {
  it("drops Hobart-style single-station days once representative coverage exists", () => {
    const series = [
      ...Array.from({ length: 47 }, (_, index) =>
        point(day(89 - index, "2026-12-26"), 259.9, 1),
      ),
      ...Array.from({ length: 43 }, (_, index) =>
        point(day(42 - index, "2026-12-26"), 188.4, 18),
      ),
    ];

    expect(representativeStationFloor(series)).toBe(5);
    const filtered = filterRepresentativeHistory(series);
    expect(filtered).toHaveLength(43);
    expect(filtered.every((item) => item.stationCount >= 5)).toBe(true);
    expect(filtered[0]?.median).toBe(188.4);

    const inflated = summariseHistory(series.map(({ stationCount: _stationCount, ...rest }) => rest));
    const honest = summariseHistory(series);
    expect(inflated?.average).toBeGreaterThan(220);
    expect(honest?.average).toBeCloseTo(188.4, 1);
    expect(honest?.high).toBeLessThan(200);
  });

  it("keeps low-sample days when the whole region is tiny", () => {
    const series = Array.from({ length: 10 }, (_, index) =>
      point(day(9 - index), 191.2, 2),
    );
    expect(representativeStationFloor(series)).toBe(0);
    expect(filterRepresentativeHistory(series)).toHaveLength(10);
  });
});

describe("insufficient buying verdicts", () => {
  it("refuses a Typical / Fair time to fill verdict for Perth-length history", () => {
    const series = [point("2026-12-25", 176.4, 40), point("2026-12-26", 176.8, 42)];
    const stats = summariseHistory(series);
    expect(series.length).toBeLessThan(MIN_REPRESENTATIVE_HISTORY_DAYS);

    const advice = buyingAdvice({ price: 176.8, fuelType: "U91", series });
    expect(advice.kind).toBe("insufficient");
    expect(advice.badge).toBe("Building history");
    expect(advice.fillHint).toBe("Early data");
    expect(advice.guidance).toBe(
      "Only 2 days of price history so far — check back once a full week is recorded",
    );

    const verdict = priceVerdict({
      price: 176.8,
      stats: stats!,
      regionLabel: "Perth",
      series,
      fuelType: "U91",
    });
    expect(verdict.id).toBe("insufficient");
    expect(verdict.label).toBe("Building history");
    expect(verdict.fillHint).toBe("Early data");

    const cycle = cycleFillVerdict(stats, "Perth", {
      series,
      fuelType: "U91",
      price: 176.8,
    });
    expect(cycle.kind).toBe("insufficient");
    expect(cycle.label).toBe("Building history");
    expect(cycle.detail).toMatch(/full week is recorded/);
  });

  it("still issues a typical verdict once a full representative week exists", () => {
    const series = Array.from({ length: 7 }, (_, index) =>
      point(day(6 - index), 192.4, 30),
    );
    const advice = buyingAdvice({ price: 192.5, fuelType: "E10", series });
    expect(advice.kind).toBe("typical");
    expect(advice.badge).toBe("Typical");
  });
});
