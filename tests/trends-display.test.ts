import { describe, expect, it } from "vitest";
import {
  cheapestHistoryDay,
  formatWeeklyDelta,
  weeklyAverageDelta,
} from "../lib/trends-display";
import type { DailyHistoryPoint } from "../lib/history";

function point(date: string, median: number): DailyHistoryPoint {
  return {
    date,
    min: median - 2,
    p10: median - 1,
    median,
    p90: median + 1,
    max: median + 2,
    stationCount: 12,
  };
}

describe("trends display helpers", () => {
  it("returns Building history territory when fewer than 7 days exist", () => {
    expect(
      cheapestHistoryDay([
        point("2026-12-20", 190),
        point("2026-12-21", 188),
      ]),
    ).toBeNull();
    expect(weeklyAverageDelta([point("2026-12-21", 188)])).toBeNull();
  });

  it("picks the cheapest median day once a week of history exists", () => {
    const series = [
      point("2026-12-19", 201),
      point("2026-12-20", 198),
      point("2026-12-21", 194.2),
      point("2026-12-22", 196),
      point("2026-12-23", 199),
      point("2026-12-24", 197),
      point("2026-12-25", 195),
    ];
    expect(cheapestHistoryDay(series)).toEqual({
      date: "2026-12-21",
      median: 194.2,
    });
  });

  it("computes a weekly delta from the latest median", () => {
    const series = Array.from({ length: 8 }, (_, index) =>
      point(`2026-12-${String(18 + index).padStart(2, "0")}`, 180 + index),
    );
    expect(weeklyAverageDelta(series)).toBe(7);
    expect(formatWeeklyDelta(7)).toBe("+7.0c vs last week");
    expect(formatWeeklyDelta(-1.4)).toBe("-1.4c vs last week");
    expect(formatWeeklyDelta(0)).toBe("Unchanged vs last week");
  });
});
