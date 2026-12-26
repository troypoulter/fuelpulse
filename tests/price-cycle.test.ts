import { describe, expect, it } from "vitest";
import { buyingAdvice, type PriceCyclePoint } from "../lib/price-cycle";
import { cycleFillVerdict, priceVerdict, summariseHistory } from "../lib/verdict";

function day(offsetFromEnd: number, end = "2026-12-26"): string {
  const date = new Date(`${end}T00:00:00Z`);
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

function seriesFromMedians(medians: number[], end = "2026-12-26"): PriceCyclePoint[] {
  return medians.map((median, index) =>
    point(day(medians.length - 1 - index, end), median),
  );
}

/** Greater Sydney E10 rebound: cheap early December, climbing into Boxing Day, 90d avg inflated by an October spike. */
function greaterSydneyE10Rebound(): PriceCyclePoint[] {
  const points: PriceCyclePoint[] = [];
  for (let offset = 89; offset >= 0; offset -= 1) {
    const date = day(offset);
    let median = 228;
    if (date >= "2026-10-01" && date <= "2026-10-20") median = 236.5;
    if (date >= "2026-11-15") median = 198;
    if (date === "2026-12-01") median = 187.9;
    if (date > "2026-12-01" && date < "2026-12-19") {
      median = 187.9 + ((190.9 - 187.9) * (Number(date.slice(8)) - 1)) / 18;
    }
    if (date === "2026-12-19") median = 190.9;
    if (date > "2026-12-19") {
      const dayNum = Number(date.slice(8));
      median = 190.9 + ((195.9 - 190.9) * (dayNum - 19)) / 7;
    }
    if (date === "2026-12-26") median = 195.9;
    points.push(point(date, Math.round(median * 10) / 10));
  }

  const average =
    points.reduce((sum, item) => sum + item.median, 0) / points.length;
  const scaleTarget = 215.4;
  if (Math.abs(average - scaleTarget) > 0.05) {
    const early = points.filter((item) => (item.date ?? "") < "2026-12-01");
    const late = points.filter((item) => (item.date ?? "") >= "2026-12-01");
    const lateSum = late.reduce((sum, item) => sum + item.median, 0);
    const neededEarlyAvg = (scaleTarget * points.length - lateSum) / early.length;
    const earlyAvg = early.reduce((sum, item) => sum + item.median, 0) / early.length;
    const delta = neededEarlyAvg - earlyAvg;
    for (const item of early) {
      item.median = Math.round((item.median + delta) * 10) / 10;
      item.min = item.median - 4;
      item.max = item.median + 4;
      item.p10 = item.median - 1.5;
      item.p90 = item.median + 1.5;
    }
  }
  return points;
}

describe("honest petrol buying advice", () => {
  it("does not call the Greater Sydney E10 rebound a recent low", () => {
    const series = greaterSydneyE10Rebound();
    const stats = summariseHistory(series);
    expect(stats).toBeTruthy();
    expect(series.at(-1)?.median).toBe(195.9);
    expect(series.find((item) => item.date === "2026-12-01")?.median).toBe(187.9);
    expect(series.find((item) => item.date === "2026-12-19")?.median).toBe(190.9);
    expect(stats!.average).toBeGreaterThan(210);

    const advice = buyingAdvice({
      price: 195.9,
      fuelType: "E10",
      series,
    });
    expect(advice.badge).toBe("Rising");
    expect(advice.kind).toBe("rising");
    expect(advice.guidance).toMatch(/Up 5\.0c this week/);
    expect(advice.guidance).not.toMatch(/recent low/i);
    expect(advice.guidance).not.toMatch(/sitting near/i);
    expect(advice.badge.split(/\s+/).length).toBeLessThanOrEqual(2);

    const verdict = priceVerdict({
      price: 195.9,
      stats: stats!,
      regionLabel: "Greater Sydney",
      series,
      fuelType: "E10",
    });
    expect(verdict.label).toBe("Rising");
    expect(verdict.detail).not.toMatch(/sitting near the recent low/i);
    expect(verdict.fillHint).not.toBe("Fill now");

    const cycle = cycleFillVerdict(stats, "Greater Sydney", {
      series,
      fuelType: "E10",
      price: 195.9,
    });
    expect(cycle.label).toBe("Rising");
    expect(cycle.detail).not.toMatch(/sitting near the recent low/i);
  });

  it("labels a true 30-day trough as near low", () => {
    const medians = [
      ...Array.from({ length: 20 }, (_, i) => 198 - i * 0.4),
      188.2,
      187.6,
      187.4,
      187.5,
      187.4,
    ];
    const series = seriesFromMedians(medians);
    const advice = buyingAdvice({ price: 187.4, fuelType: "U91", series });
    expect(advice.badge).toBe("Near low");
    expect(advice.guidance).toBe("Fill now — near the 30-day low");
  });

  it("labels a falling cycle that has not reached the trough", () => {
    const medians = [
      186.4,
      187.1,
      188.8,
      191.2,
      194.6,
      198.1,
      201.4,
      204.2,
      204.8,
      204.1,
      203.6,
      203.1,
      202.4,
      201.8,
      201.1,
      200.4,
      199.6,
      198.8,
      198.1,
      197.4,
      196.8,
      196.2,
      195.5,
      194.9,
    ];
    const series = seriesFromMedians(medians);
    const advice = buyingAdvice({ price: 194.9, fuelType: "P95", series });
    expect(advice.badge).toBe("Falling");
    expect(advice.guidance).toBe("Prices are dropping — wait if you can");
  });

  it("labels a price near the recent high as high", () => {
    const medians = [
      ...Array.from({ length: 20 }, () => 186),
      190,
      194,
      198,
      202,
      206,
      209.4,
    ];
    const series = seriesFromMedians(medians);
    const advice = buyingAdvice({ price: 209.2, fuelType: "P98", series });
    expect(advice.badge).toBe("High");
    expect(advice.guidance).toBe("Top up only — near recent highs");
  });

  it("labels a mid-range steady price as typical", () => {
    const series = seriesFromMedians(Array.from({ length: 30 }, () => 192.4));
    const advice = buyingAdvice({ price: 192.5, fuelType: "E10", series });
    expect(advice.badge).toBe("Typical");
    expect(advice.kind).toBe("typical");
  });

  it("does not treat a below-90d-average price as a fill-now low without series", () => {
    const stats = summariseHistory([
      { min: 186, p10: 187.9, median: 215.4, p90: 230, max: 236 },
      { min: 186, p10: 188.4, median: 195.9, p90: 210, max: 214 },
    ]);
    const verdict = priceVerdict({
      price: 195.9,
      stats: stats!,
      regionLabel: "Greater Sydney",
      fuelType: "E10",
    });
    expect(verdict.label).not.toBe("Good price");
    expect(verdict.detail).not.toMatch(/sitting near the recent low/i);
    expect(verdict.fillHint).not.toBe("Fill now");
  });
});

describe("diesel and LPG advice", () => {
  it("uses trend language for diesel instead of petrol cycle copy", () => {
    const series = seriesFromMedians([
      ...Array.from({ length: 23 }, () => 178.2),
      178.4,
      178.1,
      178.3,
      178.0,
      178.2,
      178.5,
      178.4,
    ]);
    const advice = buyingAdvice({ price: 178.4, fuelType: "DL", series });
    expect(["Steady", "Below average", "Elevated"]).toContain(advice.badge);
    expect(advice.badge).not.toBe("Rising");
    expect(advice.badge).not.toBe("Near low");
    expect(advice.guidance).toMatch(/Diesel/);
    expect(advice.guidance).not.toMatch(/fill now/i);
    expect(advice.guidance).not.toMatch(/cycle/i);
    expect(advice.fuelClass).toBe("diesel");
  });

  it("labels elevated premium diesel honestly", () => {
    const series = seriesFromMedians([
      ...Array.from({ length: 24 }, () => 186),
      190,
      192,
      193.5,
      194.2,
      195,
      195.4,
    ]);
    const advice = buyingAdvice({ price: 195.4, fuelType: "PDL", series });
    expect(advice.badge).toBe("Elevated");
    expect(advice.guidance).toMatch(/Diesel is elevated/);
  });

  it("labels cheaper LPG as below average without petrol fill-now copy", () => {
    const series = seriesFromMedians([
      ...Array.from({ length: 24 }, () => 102),
      99.4,
      98.8,
      98.1,
      97.6,
      97.2,
      96.8,
    ]);
    const advice = buyingAdvice({ price: 96.8, fuelType: "LPG", series });
    expect(advice.badge).toBe("Below average");
    expect(advice.guidance).toMatch(/LPG is below the recent average/);
    expect(advice.guidance).not.toMatch(/Fill now/);
    expect(advice.fuelClass).toBe("lpg");
  });
});

describe("short badge labels", () => {
  it("keeps every short verdict pill to two words or fewer", () => {
    const badges = [
      "Near low",
      "Rising",
      "Falling",
      "High",
      "Typical",
      "Steady",
      "Below average",
      "Elevated",
      "Building history",
    ];
    for (const badge of badges) {
      expect(badge.split(/\s+/).length).toBeLessThanOrEqual(2);
    }
  });
});
