import { describe, expect, it } from "vitest";
import {
  CHEAP_DOT_RADIUS_MULTIPLIER,
  mapDotSortKey,
  priceRange,
  priceSpread01,
  unclusteredCircleOpacityPaint,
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

  it("keeps zoom interpolate top-level and boosts cheap radius without price-based shrink", () => {
    const radius = unclusteredCircleRadiusPaint(MAP_PILL_ZOOM);
    expect(radius[0]).toBe("interpolate");
    expect(radius[2]).toEqual(["zoom"]);
    const encoded = JSON.stringify(radius);
    expect(encoded).toContain(String(CHEAP_DOT_RADIUS_MULTIPLIER));
    expect(encoded).not.toContain("priceSpread");

    const stroke = unclusteredCircleStrokeWidthPaint();
    expect(stroke[0]).toBe("interpolate");
    expect(stroke[2]).toEqual(["zoom"]);
    expect(JSON.stringify(stroke)).toContain("0.4");

    const opacity = unclusteredCircleOpacityPaint();
    expect(opacity[0]).toBe("interpolate");
    expect(opacity[2]).toEqual(["zoom"]);
    expect(radius).toContain(4);
  });
});
