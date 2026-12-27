import { describe, expect, it } from "vitest";
import { parseStationSlugParam } from "../lib/station-slug";

describe("parseStationSlugParam", () => {
  it("accepts positive integer slugs", () => {
    expect(parseStationSlugParam("1")).toBe(1);
    expect(parseStationSlugParam("42")).toBe(42);
  });

  it("rejects non-integer slugs", () => {
    expect(parseStationSlugParam("12abc")).toBeNull();
    expect(parseStationSlugParam("12.5")).toBeNull();
    expect(parseStationSlugParam("")).toBeNull();
    expect(parseStationSlugParam("-1")).toBeNull();
  });
});