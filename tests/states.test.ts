import { describe, expect, it } from "vitest";
import { statesOverlappingBounds } from "../lib/states";

describe("viewport state coverage", () => {
  it("returns NSW for a Sydney viewport", () => {
    expect(
      statesOverlappingBounds({
        minLat: -33.95,
        maxLat: -33.8,
        minLng: 151.1,
        maxLng: 151.3,
      }),
    ).toContain("NSW");
  });

  it("includes neighbouring states when the viewport crosses a border", () => {
    const states = statesOverlappingBounds({
      minLat: -35.6,
      maxLat: -35.1,
      minLng: 148.9,
      maxLng: 149.3,
    });
    expect(states).toEqual(expect.arrayContaining(["ACT", "NSW"]));
  });
});
