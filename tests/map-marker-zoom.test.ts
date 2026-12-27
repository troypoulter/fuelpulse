import { describe, expect, it } from "vitest";
import {
  MAP_CLUSTER_MAX_ZOOM,
  MAP_PILL_ZOOM,
  mapMarkerPresentation,
  showDomPricePills,
  showVectorStationMarkers,
} from "../lib/map-marker-zoom";

describe("map marker zoom thresholds", () => {
  it("shows vector markers below pill zoom and pills at or above pill zoom", () => {
    for (const zoom of [10, 10.8, 11, 11.5, 12, 14]) {
      expect(showDomPricePills(zoom)).toBe(zoom >= MAP_PILL_ZOOM);
      expect(showVectorStationMarkers(zoom)).toBe(zoom < MAP_PILL_ZOOM);
    }
  });

  it("keeps cluster max zoom above the pill handoff", () => {
    expect(MAP_CLUSTER_MAX_ZOOM).toBeGreaterThan(MAP_PILL_ZOOM);
  });

  it("maps presentation mode at the pill threshold", () => {
    expect(mapMarkerPresentation(10.9)).toBe("vector");
    expect(mapMarkerPresentation(11)).toBe("pill");
  });
});