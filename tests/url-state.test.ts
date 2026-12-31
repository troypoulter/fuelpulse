import { describe, expect, it } from "vitest";
import {
  DEFAULT_APP_URL_STATE,
  parseAppUrlSearch,
  serializeAppUrlSearch,
  appUrlStateFromRuntime,
  filtersFromUrlState,
  resolveVisitorFuel,
  urlStateHasViewport,
} from "../lib/url-state";
import { DEFAULT_STATION_FILTERS } from "../lib/station-filters";

describe("parseAppUrlSearch", () => {
  it("applies defaults for an empty search object", () => {
    expect(parseAppUrlSearch({})).toEqual(DEFAULT_APP_URL_STATE);
  });

  it("parses shareable map and station params", () => {
    const parsed = parseAppUrlSearch({
      fuel: "P98",
      station: "1234",
      lat: "-33.70471234",
      lng: "151.099199",
      z: "13.04",
      tab: "map",
    });
    expect(parsed.fuel).toBe("P98");
    expect(parsed.station).toBe(1234);
    expect(parsed.lat).toBe(-33.7047);
    expect(parsed.lng).toBe(151.0992);
    expect(parsed.z).toBe(13);
  });

  it("maps legacy /search params", () => {
    const parsed = parseAppUrlSearch({
      lat: -33.89,
      long: 151.27,
      fuelType: "E10",
      location: "Bondi NSW 2026",
      sortBy: "distance",
      tankSize: 60,
    });
    expect(parsed.lng).toBe(151.27);
    expect(parsed.fuel).toBe("E10");
    expect(parsed.q).toBe("Bondi NSW 2026");
    expect(parsed.sort).toBe("distance");
    expect(parsed.tank).toBe(60);
  });

  it("parses trends tab params", () => {
    const parsed = parseAppUrlSearch({
      tab: "trends",
      area: "greater-sydney",
      fuel: "U91",
      range: "90d",
    });
    expect(parsed.tab).toBe("trends");
    expect(parsed.area).toBe("greater-sydney");
    expect(parsed.fuel).toBe("U91");
    expect(parsed.range).toBe(90);
  });

  it("parses list filters", () => {
    const parsed = parseAppUrlSearch({
      tab: "list",
      fuel: "E10",
      brands: "ampol,bp",
      truePrice: "1",
      open: "1",
    });
    expect(parsed.tab).toBe("list");
    expect(parsed.brands).toEqual(["ampol", "bp"]);
    expect(parsed.truePrice).toBe(true);
    expect(parsed.open).toBe(true);
  });

  it("clears lat/lng when coordinates are outside Australia", () => {
    const parsed = parseAppUrlSearch({ lat: 51.5, lng: -0.1, q: "London" });
    expect(parsed.lat).toBeUndefined();
    expect(parsed.lng).toBeUndefined();
    expect(parsed.q).toBe("London");
  });

  it("fails safely on malformed values", () => {
    const parsed = parseAppUrlSearch({
      fuel: "NOSUCH",
      tab: "nope",
      lat: 999,
      lng: 999,
      station: -1,
      z: 99,
      tank: 2,
      eff: 1,
      sort: "weird",
      brands: "not-a-brand",
    });
    expect(parsed.fuel).toBe("U91");
    expect(parsed.tab).toBe("map");
    expect(parsed.lat).toBeUndefined();
    expect(parsed.lng).toBeUndefined();
    expect(parsed.station).toBeUndefined();
    expect(parsed.z).toBeUndefined();
    expect(parsed.tank).toBe(50);
    expect(parsed.brands).toEqual([]);
    expect(parsed.sort).toBe("price");
  });
});

describe("serializeAppUrlSearch", () => {
  it("omits default params for a clean home URL", () => {
    expect(serializeAppUrlSearch(DEFAULT_APP_URL_STATE)).toEqual({});
  });

  it("round-trips non-default state", () => {
    const state = parseAppUrlSearch({
      tab: "list",
      fuel: "P95",
      station: 42,
      lat: -33.7047,
      lng: 151.0991,
      z: 14.2,
      q: "Hornsby NSW 2077",
      brands: "ampol",
      truePrice: "1",
      tank: 70,
      eff: 8.5,
      sort: "best",
      open: "1",
      h24: "1",
      area: "greater-sydney",
      range: "30d",
    });
    const serialized = serializeAppUrlSearch(state);
    const reparsed = parseAppUrlSearch(serialized);
    expect(reparsed.tab).toBe(state.tab);
    expect(reparsed.fuel).toBe(state.fuel);
    expect(reparsed.station).toBe(state.station);
    expect(reparsed.lat).toBe(state.lat);
    expect(reparsed.lng).toBe(state.lng);
    expect(reparsed.q).toBe(state.q);
    expect(reparsed.brands).toEqual(state.brands);
    expect(reparsed.truePrice).toBe(true);
    expect(reparsed.tank).toBe(70);
    expect(reparsed.eff).toBe(8.5);
    expect(reparsed.sort).toBe("best");
    expect(reparsed.open).toBe(true);
    expect(reparsed.h24).toBe(true);
    expect(reparsed.area).toBe("greater-sydney");
    expect(reparsed.range).toBe(30);
  });
});

describe("helpers", () => {
  it("resolves fuel from URL, then saved prefs, then default", () => {
    expect(resolveVisitorFuel({}, "P98")).toBe("P98");
    expect(resolveVisitorFuel({ fuel: "E10" }, "P98")).toBe("E10");
    expect(resolveVisitorFuel({ fuelType: "DL" }, "U91")).toBe("DL");
    expect(resolveVisitorFuel({}, DEFAULT_APP_URL_STATE.fuel)).toBe("U91");
  });

  it("builds filters from URL state", () => {
    expect(
      filtersFromUrlState({
        ...DEFAULT_APP_URL_STATE,
        brands: ["bp"],
        open: true,
        h24: true,
      }),
    ).toEqual({
      brands: ["bp"],
      openNow: true,
      only24h: true,
    });
  });

  it("detects viewport in URL", () => {
    expect(urlStateHasViewport(DEFAULT_APP_URL_STATE)).toBe(false);
    expect(
      urlStateHasViewport({
        ...DEFAULT_APP_URL_STATE,
        lat: -33.8,
        lng: 151.2,
      }),
    ).toBe(true);
  });

  it("runtime snapshot uses rounded coordinates", () => {
    const state = appUrlStateFromRuntime({
      tab: "map",
      fuelType: "E10",
      stationId: null,
      lat: -33.123456789,
      lng: 151.987654321,
      zoom: 12.34,
      location: "Test",
      filters: DEFAULT_STATION_FILTERS,
      truePrice: false,
      tankSize: 50,
      consumption: 7.3,
      sortBy: "price",
      range: 90,
    });
    expect(state.lat).toBe(-33.1235);
    expect(state.lng).toBe(151.9877);
    expect(state.z).toBe(12.3);
  });
});
