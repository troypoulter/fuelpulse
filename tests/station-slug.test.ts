import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseStationSlugParam,
  seedStationPageHistory,
} from "../lib/station-slug";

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

describe("seedStationPageHistory", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("prepends parent search href for cold-open station pages", () => {
    const replaceState = vi.fn();
    const pushState = vi.fn();
    vi.stubGlobal("window", {
      history: {
        length: 1,
        state: {},
        replaceState,
        pushState,
      },
      location: {
        pathname: "/stations/42",
        search: "?lat=-33&lng=151",
        origin: "http://127.0.0.1:3456",
      },
    });
    vi.stubGlobal("document", { referrer: "" });

    seedStationPageHistory("/search?lat=-33&lng=151&q=Bondi");

    expect(replaceState).toHaveBeenCalledWith(
      expect.objectContaining({ fuelpulseStationHistorySeeded: true }),
      "",
      "/search?lat=-33&lng=151&q=Bondi",
    );
    expect(pushState).toHaveBeenCalledWith(
      { fuelpulseStationHistorySeeded: true },
      "",
      "/stations/42?lat=-33&lng=151",
    );
  });

  it("skips seeding when the visitor arrived from an in-app link", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      history: { length: 2, state: {}, replaceState, pushState: vi.fn() },
      location: {
        pathname: "/stations/1",
        search: "",
        origin: "http://127.0.0.1:3456",
      },
    });
    vi.stubGlobal("document", {
      referrer: "http://127.0.0.1:3456/search?q=Bondi",
    });

    seedStationPageHistory("/search");

    expect(replaceState).not.toHaveBeenCalled();
  });

  it("does not re-seed when the stack is already marked", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("window", {
      history: {
        length: 2,
        state: { fuelpulseStationHistorySeeded: true },
        replaceState,
        pushState: vi.fn(),
      },
      location: {
        pathname: "/stations/1",
        search: "",
        origin: "http://127.0.0.1:3456",
      },
    });
    vi.stubGlobal("document", { referrer: "" });

    seedStationPageHistory("/search");

    expect(replaceState).not.toHaveBeenCalled();
  });
});