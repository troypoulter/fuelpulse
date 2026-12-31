import { describe, expect, it } from "vitest";
import {
  MAP_LABEL_MIN_ZOOM,
  MAP_PILL_ZOOM,
  mapMarkerPresentation,
  pickDomPillStations,
  showDomPricePills,
  showStationPriceLabels,
  stationsInMapBounds,
  viewportCheapestStationId,
} from "@/lib/map-marker-zoom";

describe("map-marker-zoom", () => {
  it("switches from vector dots to DOM pills at MAP_PILL_ZOOM", () => {
    expect(showDomPricePills(MAP_PILL_ZOOM - 0.1)).toBe(false);
    expect(showDomPricePills(MAP_PILL_ZOOM)).toBe(true);
    expect(mapMarkerPresentation(10.9)).toBe("vector");
    expect(mapMarkerPresentation(11)).toBe("pill");
  });

  it("shows GPU price labels only in the mid zoom band", () => {
    expect(showStationPriceLabels(MAP_LABEL_MIN_ZOOM - 0.1)).toBe(false);
    expect(showStationPriceLabels(MAP_LABEL_MIN_ZOOM)).toBe(true);
    expect(showStationPriceLabels(MAP_PILL_ZOOM - 0.1)).toBe(true);
    expect(showStationPriceLabels(MAP_PILL_ZOOM)).toBe(false);
  });

  it("filters stations to map bounds", () => {
    const bounds = {
      contains: ([lng, lat]: [number, number]) =>
        lat >= -34 && lat <= -33 && lng >= 150 && lng <= 152,
    };
    const rows = [
      { id: 1, latitude: -33.7, longitude: 151.1, price: 190 },
      { id: 2, latitude: -35, longitude: 151.1, price: 180 },
    ];
    expect(stationsInMapBounds(rows, bounds).map((row) => row.id)).toEqual([1]);
  });

  it("picks the cheapest station in the viewport set", () => {
    expect(
      viewportCheapestStationId([
        { id: 3, price: 192 },
        { id: 1, price: 188 },
        { id: 2, price: 192 },
      ]),
    ).toBe(1);
    expect(viewportCheapestStationId([{ id: 9, price: Number.NaN }])).toBeNull();
  });

  it("keeps the cheapest in-view stations as pills and leaves the rest as dots", () => {
    const stations = Array.from({ length: 5 }, (_, index) => ({
      id: index + 1,
      price: 200 - index,
    }));
    const picked = pickDomPillStations(stations, { max: 3, selectedId: 1, cheapestId: 5 });
    expect(picked.map((station) => station.id)).toEqual([1, 5, 4]);
  });
});
