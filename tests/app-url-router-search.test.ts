import { describe, expect, it } from "vitest";
import {
  appUrlStateToNavigateSearch,
  stringifyAppUrlLocationSearch,
} from "../lib/app-url-router-search";
import { parseAppUrlSearch } from "../lib/url-state";

describe("stringifyAppUrlLocationSearch", () => {
  it("returns an empty string for default-only state", () => {
    expect(stringifyAppUrlLocationSearch({})).toBe("");
    expect(stringifyAppUrlLocationSearch(parseAppUrlSearch({}))).toBe("");
  });

  it("uses share-button canonical range suffixes", () => {
    const query = stringifyAppUrlLocationSearch({
      tab: "trends",
      area: "greater-sydney",
      fuel: "U91",
      range: 30,
    });
  const params = new URLSearchParams(query.replace(/^\?/, ""));
    expect(Object.fromEntries(params)).toEqual({
      tab: "trends",
      area: "greater-sydney",
      fuel: "U91",
      range: "30d",
    });
  });

  it("omits default range while keeping non-default trends params", () => {
    const query = stringifyAppUrlLocationSearch(
      parseAppUrlSearch({
        tab: "trends",
        area: "greater-sydney",
        fuel: "U91",
        range: "90d",
      }),
    );
    const params = new URLSearchParams(query.replace(/^\?/, ""));
    expect(Object.fromEntries(params)).toEqual({
      tab: "trends",
      area: "greater-sydney",
      fuel: "U91",
    });
  });

  it("never serializes array brands into JSON", () => {
    expect(appUrlStateToNavigateSearch(parseAppUrlSearch({ brands: "bp,ampol" }))).toEqual({
      brands: "bp,ampol",
    });
    expect(stringifyAppUrlLocationSearch(parseAppUrlSearch({}))).not.toContain("%5B");
  });
});