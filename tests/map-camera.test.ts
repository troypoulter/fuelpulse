import { describe, expect, it } from "vitest";
import {
  mapCameraPadding,
  pinPriority,
  pinZIndex,
  shouldReloadMapStyle,
} from "../lib/map-camera";

describe("map camera padding and pin stacking", () => {
  it("adds extra bottom padding on a 390x844 phone so the cheapest bar does not hide pins", () => {
    const padding = mapCameraPadding({ width: 390, height: 844 });
    expect(padding.bottom).toBeGreaterThanOrEqual(236);
    expect(padding.top).toBe(132);
  });

  it("keeps the desktop padding on wide viewports", () => {
    expect(mapCameraPadding({ width: 1280, height: 800 }).bottom).toBe(168);
  });

  it("stacks selected pins above cheapest pins and neighbours", () => {
    expect(pinPriority({ selected: true, cheapest: true })).toBe(3);
    expect(pinPriority({ cheapest: true })).toBe(2);
    expect(pinPriority({})).toBe(1);
    expect(Number(pinZIndex({ selected: true }))).toBeGreaterThan(
      Number(pinZIndex({ cheapest: true })),
    );
  });

  it("reloads the map style only when the theme URL changes", () => {
    expect(
      shouldReloadMapStyle(
        "https://tiles.openfreemap.org/styles/positron",
        "https://tiles.openfreemap.org/styles/dark",
      ),
    ).toBe(true);
    expect(
      shouldReloadMapStyle(
        "https://tiles.openfreemap.org/styles/dark",
        "https://tiles.openfreemap.org/styles/dark",
      ),
    ).toBe(false);
  });
});
