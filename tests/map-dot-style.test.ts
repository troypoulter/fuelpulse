import { describe, expect, it } from "vitest";
import {
  mapDotSortKey,
  priceRange,
  priceSpread01,
  UNCLUSTERED_MIN_CHEAP_RADIUS_LOW_ZOOM,
  unclusteredCircleRadiusPaint,
  unclusteredCircleStrokeWidthPaint,
} from "../lib/map-dot-style";
import { MAP_PILL_ZOOM } from "../lib/map-marker-zoom";

describe("map dot price emphasis", () => {
  it("normalizes price spread between min and max", () => {
    expect(priceSpread01(190, 180, 200)).toBe(0.5);
    expect(priceSpread01(180, 180, 200)).toBe(0);
    expect(priceSpread01(200, 180, 200)).toBe(1);
    expect(priceSpread01(190, 190, 190)).toBe(0);
  });

  it("derives min/max for the visible price set", () => {
    expect(priceRange([201.9, 189.5, 195.2])).toEqual({ min: 189.5, max: 201.9 });
  });

  it("stacks cheaper stations above dearer ones after pin priority", () => {
    const cheap = mapDotSortKey({ pinPriority: 1, price: 189 });
    const dear = mapDotSortKey({ pinPriority: 1, price: 205 });
    expect(cheap).toBeGreaterThan(dear);
    expect(mapDotSortKey({ pinPriority: 3, price: 205 })).toBeGreaterThan(cheap);
  });

  it("keeps zoom interpolate top-level and floors cheap radius at low zoom", () => {
    const radius = unclusteredCircleRadiusPaint(MAP_PILL_ZOOM);
    expect(radius[0]).toBe("interpolate");
    expect(radius[2]).toEqual(["zoom"]);
    const z6Stop = radius[8];
    expect(JSON.stringify(z6Stop)).toContain(String(UNCLUSTERED_MIN_CHEAP_RADIUS_LOW_ZOOM));

    const stroke = unclusteredCircleStrokeWidthPaint();
    expect(stroke[0]).toBe("interpolate");
    expect(stroke[2]).toEqual(["zoom"]);
    expect(JSON.stringify(stroke)).toContain("0.5");
  });
});
