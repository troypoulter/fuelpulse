import { describe, expect, it } from "vitest";
import { formatTrendsTankSummary } from "../lib/trends-display";

describe("formatTrendsTankSummary", () => {
  it("describes savings versus the cycle peak", () => {
    const summary = formatTrendsTankSummary({
      todayCents: 195.5,
      lowCents: 188.2,
      highCents: 210.4,
      tankLitres: 50,
      days: 90,
    });
    expect(summary?.headline).toBe("~$97.75 for 50L today");
    expect(summary?.detail).toBe("Save ~$7.45 vs cycle peak");
  });

  it("describes extra cost versus the cycle low", () => {
    const summary = formatTrendsTankSummary({
      todayCents: 210.4,
      lowCents: 188.2,
      highCents: 210.4,
      tankLitres: 50,
      days: 90,
    });
    expect(summary?.detail).toBe("+$11.10 vs 90d low");
  });
});