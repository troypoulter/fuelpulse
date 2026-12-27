import { describe, expect, it } from "vitest";
import { stationMatchesFilters } from "../lib/station-filters";

describe("stationMatchesFilters", () => {
  const base = {
    brand: "BP",
    name: "BP Test",
    openingHours: null as string | null,
    is24Hours: 0 as number | null,
    state: "NSW",
  };

  it("open now excludes stations with unknown hours", () => {
    expect(
      stationMatchesFilters(base, { brands: [], openNow: true, only24h: false }),
    ).toBe(false);
  });

  it("only24h accepts any truthy is24Hours flag", () => {
    expect(
      stationMatchesFilters(
        { ...base, is24Hours: 1 },
        { brands: [], openNow: false, only24h: true },
      ),
    ).toBe(true);
    expect(
      stationMatchesFilters(
        { ...base, is24Hours: true },
        { brands: [], openNow: false, only24h: true },
      ),
    ).toBe(true);
  });
});