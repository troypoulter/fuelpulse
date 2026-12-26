import { afterEach, describe, expect, it, vi } from "vitest";
import { PREFS_STORAGE_KEY } from "../lib/prefs";
import {
  expandSnapshotStationHours,
  formatFreshness,
  hydrateInitialSnapshot,
  prefetchRemainingActiveStates,
  resolveInitialState,
  saveDataEnabled,
  shouldEagerPrefetchOtherStates,
  statesToLoadOnDemand,
} from "../lib/snapshot-client";
import { quartileTone, tankSavings } from "../lib/search-local";

function installMemoryStorage() {
  const store = new Map<string, string>();
  const memoryStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  } satisfies Storage;

  vi.stubGlobal("window", { localStorage: memoryStorage });
  vi.stubGlobal("localStorage", memoryStorage);
  return memoryStorage;
}

describe("snapshot client helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("defaults the first state to NSW when nothing is stored", () => {
    expect(resolveInitialState()).toBe("NSW");
    expect(resolveInitialState("WA")).toBe("WA");
  });

  it("prefers the last stored state over geolocation", () => {
    const storage = installMemoryStorage();
    storage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ lastState: "WA", lastLat: -33.86, lastLng: 151.2 }),
    );
    expect(resolveInitialState("NSW")).toBe("WA");
  });

  it("hydrates the last stored state from localStorage", () => {
    const storage = installMemoryStorage();
    storage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ lastState: "TAS" }),
    );
    storage.setItem(
      "fuelpulse:snapshot:TAS",
      JSON.stringify({
        state: "TAS",
        etag: '"abc"',
        stationCount: 1,
        updatedAt: "2026-01-01T00:00:00.000Z",
        lastCheckedAt: "2026-01-01T00:00:00.000Z",
        stations: [],
      }),
    );
    expect(hydrateInitialSnapshot()?.state).toBe("TAS");
  });

  it("skips background state prefetch when Save-Data is enabled", async () => {
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(saveDataEnabled()).toBe(true);
    await prefetchRemainingActiveStates("NSW");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not eagerly prefetch WA or TAS after an NSW first paint", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(shouldEagerPrefetchOtherStates()).toBe(false);
    await prefetchRemainingActiveStates("NSW");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("loads another state only when the viewport or search enters it", () => {
    expect(
      statesToLoadOnDemand({
        loaded: ["NSW"],
        bounds: { minLat: -33.95, maxLat: -33.85, minLng: 151.2, maxLng: 151.3 },
        lat: -33.89,
        lng: 151.27,
      }),
    ).toEqual([]);
    expect(
      statesToLoadOnDemand({
        loaded: ["NSW"],
        bounds: { minLat: -32.1, maxLat: -31.9, minLng: 115.8, maxLng: 115.9 },
        lat: -31.95,
        lng: 115.86,
      }),
    ).toEqual(["WA"]);
  });

  it("expands compact snapshot hours for display", () => {
    const expanded = expandSnapshotStationHours({
      id: 62,
      code: "WA:perth1",
      name: "Puma Perth CBD",
      brand: "Puma",
      address: "St Georges Tce, Perth WA 6000",
      state: "WA",
      lat: -31.95,
      lng: 115.86,
      delay: 0,
      prices: { U91: 169.9 },
      updated: { U91: "2026-12-26T00:00:00.000Z" },
      hours: "=0500-2200",
    });
    expect(expanded.hours).toContain("\"mon\"");
    expect(expanded.hours).toContain("05:00");
  });

  it("formats a compact freshness label", () => {
    expect(formatFreshness(undefined, new Date().toISOString())).toBe(
      "Checked just now",
    );
  });
});

describe("price maths", () => {
  it("computes tank savings against a nearby baseline", () => {
    expect(tankSavings(180, 192.8, 50)).toBeCloseTo(6.4, 5);
  });

  it("marks the cheapest quartile as cheap", () => {
    expect(quartileTone(170, [170, 180, 190, 200])).toBe("cheap");
    expect(quartileTone(200, [170, 180, 190, 200])).toBe("high");
  });
});
