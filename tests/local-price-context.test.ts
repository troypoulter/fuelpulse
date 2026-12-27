import { describe, expect, it } from "vitest";
import {
  formatLocalPriceComparison,
  markerPercentOnRange,
  summariseLocalFuelPrices,
} from "../lib/local-price-context";

describe("local price context", () => {
  it("summarises local min, max, and average", () => {
    expect(summariseLocalFuelPrices([190, 200, 210])).toEqual({
      low: 190,
      high: 210,
      average: 200,
      count: 3,
    });
  });

  it("describes the cheapest nearby station", () => {
    const stats = summariseLocalFuelPrices([192.9, 207.9, 199.5])!;
    expect(
      formatLocalPriceComparison({ stationPriceCents: 192.9, stats, tankLitres: 50 }),
    ).toBe("Cheapest nearby · 7.2c below local avg");
  });

  it("describes a dearer station with tank cost", () => {
    const stats = summariseLocalFuelPrices([192.9, 207.9, 199.5])!;
    const line = formatLocalPriceComparison({
      stationPriceCents: 207.9,
      stats,
      tankLitres: 50,
    });
    expect(line).toMatch(/15\.0c above cheapest nearby \(192\.9c\)/);
    expect(line).toMatch(/\$7\.50 more for 50L/);
  });

  it("places markers on the local range", () => {
    expect(markerPercentOnRange(200, 190, 210)).toBe(50);
    expect(markerPercentOnRange(190, 190, 210)).toBe(0);
  });
});