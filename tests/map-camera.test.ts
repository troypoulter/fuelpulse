/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cameraCenterToRevealStation,
  effectiveMapPadding,
  mapCameraPadding,
  paddingProjectionOffset,
  sheetBottomInsetPx,
  MAP_TOP_CHROME_MARGIN_PX,
  pinPriority,
  pinZIndex,
  shouldAnimateMapPadding,
  shouldReloadMapStyle,
  stationPointNeedsReveal,
  topChromeInsetPx,
  visibleMapRect,
} from "../lib/map-camera";

describe("map camera padding and pin stacking", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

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

  it("reveals a station only when it falls outside the padded visible map", () => {
    const padding = mapCameraPadding(
      { width: 390, height: 844 },
      { stationSheetOpen: true },
    );
    const rect = visibleMapRect(390, 844, padding);
    const project = (_lngLat: [number, number]) => ({
      x: rect.left + 10,
      y: rect.bottom - 5,
    });
    const container = {
      clientWidth: 390,
      clientHeight: 844,
      getBoundingClientRect: () => ({ top: 0, left: 0, right: 390, bottom: 844 }),
    } as HTMLElement;
    vi.spyOn(document, "querySelector").mockReturnValue(null);
    expect(
      stationPointNeedsReveal(project, container, padding, 151.1, -33.7),
    ).toBe(true);
    const projectSafe = () => ({
      x: (rect.left + rect.right) / 2,
      y: rect.top + (rect.bottom - rect.top) * 0.25,
    });
  });

  it("moves a projected point by half the padding change", () => {
    expect(
      paddingProjectionOffset(
        { top: 132, bottom: 152, left: 12, right: 12 },
        { top: 120, bottom: 486, left: 12, right: 12 },
      ),
    ).toEqual({ x: 0, y: -173 });
  });

  it("shifts the camera the minimum amount to reveal a station above the sheet", () => {
    const padding = mapCameraPadding(
      { width: 390, height: 844 },
      { stationSheetOpen: true },
    );
    const center = { lng: 151.0993, lat: -33.7047 };
    const map = {
      getCenter: () => center,
      project: (lngLat: [number, number] | { lng: number; lat: number }) => {
        const lng = Array.isArray(lngLat) ? lngLat[0] : lngLat.lng;
        const lat = Array.isArray(lngLat) ? lngLat[1] : lngLat.lat;
        const x = 195 + (lng - center.lng) * 40_000;
        const y = 180 + (lat - center.lat) * 40_000;
        return { x, y };
      },
      unproject: (point: [number, number]) => ({
        lng: center.lng + (point[0] - 195) / 40_000,
        lat: center.lat + (point[1] - 180) / 40_000,
      }),
      getContainer: () =>
        ({ clientWidth: 390, clientHeight: 844 }) as unknown as HTMLElement,
    };
    const next = cameraCenterToRevealStation(map, 151.0993, -33.7047, padding);
    expect(Math.abs(next.lat - center.lat)).toBeGreaterThan(0);
  });

  it("raises top padding to the measured bottom edge of top chrome plus margin", () => {
    const mapContainer = {
      getBoundingClientRect: () => ({ top: 0, left: 0, right: 390, bottom: 844 }),
    } as HTMLElement;
    const chrome = {
      getBoundingClientRect: () => ({ top: 0, left: 0, right: 390, bottom: 118 }),
    } as HTMLElement;
    vi.spyOn(document, "querySelector").mockImplementation((sel) =>
      sel === "[data-testid=top-chrome]" ? chrome : null,
    );
    expect(topChromeInsetPx(mapContainer, MAP_TOP_CHROME_MARGIN_PX)).toBe(
      118 + MAP_TOP_CHROME_MARGIN_PX,
    );
    const base = mapCameraPadding(
      { width: 390, height: 844 },
      { stationSheetOpen: true },
    );
    expect(effectiveMapPadding(base, mapContainer).top).toBe(
      118 + MAP_TOP_CHROME_MARGIN_PX,
    );
  });

  it("uses the laid-out sheet height for bottom padding when the station sheet is open", () => {
    const mapContainer = {
      clientWidth: 390,
      clientHeight: 844,
      getBoundingClientRect: () => ({ top: 0, left: 0, right: 390, bottom: 844 }),
    } as HTMLElement;
    const sheet = {
      offsetHeight: 478,
    } as HTMLElement;
    vi.spyOn(document, "querySelector").mockImplementation((sel) =>
      sel === "[data-testid=app-sheet]" ? sheet : null,
    );
    vi.stubGlobal("innerHeight", 844);
    expect(sheetBottomInsetPx(mapContainer, MAP_TOP_CHROME_MARGIN_PX)).toBe(
      478 + MAP_TOP_CHROME_MARGIN_PX,
    );
    const base = mapCameraPadding(
      { width: 390, height: 844 },
      { stationSheetOpen: true },
    );
    expect(base.bottom).toBeGreaterThan(600);
    expect(
      effectiveMapPadding(base, mapContainer, { stationSheetOpen: true }).bottom,
    ).toBe(478 + MAP_TOP_CHROME_MARGIN_PX);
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
