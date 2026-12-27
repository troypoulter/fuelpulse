import { describe, expect, it } from "vitest";
import { resolveTrendsRegion, TrendsBadRequestError } from "../lib/history";
import { classifyRegion } from "../lib/regions";

describe("trends region resolution", () => {
  it("rejects unknown explicit region keys", () => {
    expect(() =>
      resolveTrendsRegion({ region: "nope", lat: -33.89, lng: 151.27 }),
    ).toThrow(TrendsBadRequestError);
  });

  it("infers the viewport region when region is omitted", () => {
    const region = resolveTrendsRegion({ lat: -37.8136, lng: 144.9631 });
    expect(region.key).toBe(classifyRegion(-37.8136, 144.9631).key);
  });
});