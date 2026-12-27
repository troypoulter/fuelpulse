import { describe, expect, it } from "vitest";
import { isMapShellPath, usesMapShellLayout } from "../lib/map-shell";

describe("isMapShellPath", () => {
  it("treats home and search as map shell routes", () => {
    expect(isMapShellPath("/")).toBe(true);
    expect(isMapShellPath("/search")).toBe(true);
  });

  it("includes all station paths until the router marks a not-found view", () => {
    expect(isMapShellPath("/stations/42")).toBe(true);
    expect(isMapShellPath("/stations/abc")).toBe(true);
  });

  it("excludes analytics and unknown paths", () => {
    expect(isMapShellPath("/analytics")).toBe(false);
    expect(isMapShellPath("/settings")).toBe(false);
  });
});

describe("usesMapShellLayout", () => {
  it("disables the map shell when the router is showing a not-found view", () => {
    expect(
      usesMapShellLayout("/stations/abc", [{ status: "notFound" }]),
    ).toBe(false);
    expect(usesMapShellLayout("/nope", [{ _notFound: true }])).toBe(false);
  });

  it("keeps the shell for live map routes", () => {
    expect(usesMapShellLayout("/", [])).toBe(true);
    expect(
      usesMapShellLayout("/stations/1", [{ _notFound: false }]),
    ).toBe(true);
  });
});