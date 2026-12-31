import { describe, expect, it } from "vitest";
import {
  appUrlStateToNavigateSearch,
  stringifyAppUrlLocationSearch,
} from "../lib/app-url-router-search";
import { validateAppUrlSearch } from "../lib/app-url-router-search";
import { parseAppUrlSearch } from "../lib/url-state";
import { SYDNEY_SEARCH } from "../lib/search-defaults";

describe("validateAppUrlSearch", () => {
  it("strips garbage keys and invalid coordinates", () => {
    const validated = validateAppUrlSearch({
      fuel: "GARBAGE",
      tab: "evil",
      lat: 51.5,
      lng: -0.1,
      q: "Bondi",
    });
    expect(validated.q).toBe("Bondi");
    expect(validated.fuel).toBe("U91");
    expect(validated.tab).toBe("map");
    expect(validated.lat).toBeUndefined();
    expect(validated.lng).toBeUndefined();
  });
});

describe("stringifyAppUrlLocationSearch", () => {
  it("returns an empty string for default-only state", () => {
    expect(stringifyAppUrlLocationSearch({})).toBe("");
    expect(stringifyAppUrlLocationSearch(parseAppUrlSearch({}))).toBe("");
  });

  it("uses share-button canonical range suffixes", () => {
    const query = stringifyAppUrlLocationSearch({
      tab: "trends",
      area: "greater-sydney",
      fuel: "E10",
      range: 30,
    });
    const params = new URLSearchParams(query.replace(/^\?/, ""));
    expect(Object.fromEntries(params)).toEqual({
      tab: "trends",
      area: "greater-sydney",
      fuel: "E10",
      range: "30d",
    });
  });

  it("omits default range while keeping non-default trends params", () => {
    const query = stringifyAppUrlLocationSearch(
      parseAppUrlSearch({
        tab: "trends",
        area: "greater-sydney",
        fuel: "E10",
        range: "90d",
      }),
    );
    const params = new URLSearchParams(query.replace(/^\?/, ""));
    expect(Object.fromEntries(params)).toEqual({
      tab: "trends",
      area: "greater-sydney",
      fuel: "E10",
    });
  });

  it("never serializes array brands into JSON", () => {
    expect(appUrlStateToNavigateSearch(parseAppUrlSearch({ brands: "bp,ampol" }))).toEqual({
      brands: "bp,ampol",
    });
    expect(stringifyAppUrlLocationSearch(parseAppUrlSearch({}))).not.toContain("%5B");
  });

  it("keeps viewport coords when preserveViewport is set", () => {
    const state = parseAppUrlSearch({
      fuel: "P95",
      lat: SYDNEY_SEARCH.lat,
      lng: SYDNEY_SEARCH.long,
    });
    expect(appUrlStateToNavigateSearch(state)).toEqual({ fuel: "P95" });
    expect(appUrlStateToNavigateSearch(state, { preserveViewport: true })).toEqual({
      fuel: "P95",
      lat: SYDNEY_SEARCH.lat,
      lng: SYDNEY_SEARCH.long,
    });
  });
});
