import { describe, expect, it } from "vitest";
import {
  mapCameraPadding,
  pinPriority,
  pinZIndex,
  shouldAnimateMapPadding,
  shouldReloadMapStyle,
} from "../lib/map-camera";

describe("map camera padding and pin stacking", () => {
  it("adds extra bottom padding on a 390x844 phone so the compact strip and tab bar do not hide pins", () => {
    const padding = mapCameraPadding({ width: 390, height: 844 });
    expect(padding.bottom).toBeGreaterThanOrEqual(148);
    expect(padding.bottom).toBeLessThan(220);
    expect(padding.top).toBe(132);
    expect(padding.top + padding.bottom).toBeLessThanOrEqual(844 - 96);
  });

  it("clamps padding to a short station mini-map so fitBounds still has room", () => {
    const padding = mapCameraPadding({ width: 390, height: 224 });
    expect(padding.top + padding.bottom).toBeLessThanOrEqual(224 - 96);
    expect(padding.left + padding.right).toBeLessThanOrEqual(390 - 96);
  });

  it("keeps the desktop padding on wide viewports", () => {
    expect(mapCameraPadding({ width: 1280, height: 800 }).bottom).toBe(132);
  });

  it("adds bottom padding when the station sheet covers the map on phones", () => {
    const closed = mapCameraPadding({ width: 390, height: 844 });
    const open = mapCameraPadding(
      { width: 390, height: 844 },
      { stationSheetOpen: true },
    );
    expect(open.bottom).toBeGreaterThan(600);
    expect(open.top).toBeLessThan(closed.top);
    expect(open.top + open.bottom).toBeLessThanOrEqual(844 - 96);
  });

  it("stacks selected pins above cheapest pins and neighbours", () => {
    expect(pinPriority({ selected: true, cheapest: true })).toBe(3);
    expect(pinPriority({ cheapest: true })).toBe(2);
    expect(pinPriority({})).toBe(1);
    expect(Number(pinZIndex({ selected: true }))).toBeGreaterThan(
      Number(pinZIndex({ cheapest: true })),
    );
  });

  it("compensates the camera when large mobile bottom padding changes on sheet close", () => {
    expect(shouldAnimateMapPadding(390, -500)).toBe(true);
    expect(shouldAnimateMapPadding(390, 12)).toBe(false);
    expect(shouldAnimateMapPadding(1024, -500)).toBe(false);
  });

  it("reloads the map style only when the theme URL changes", () => {
    expect(
      shouldReloadMapStyle(
        "https://tiles.openfreemap.org/styles/liberty",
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
