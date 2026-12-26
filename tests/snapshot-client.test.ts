import { afterEach, describe, expect, it, vi } from "vitest";
import { PREFS_STORAGE_KEY } from "../lib/prefs";
import {
  formatFreshness,
  hydrateInitialSnapshot,
  prefetchRemainingActiveStates,
  resolveInitialState,
  saveDataEnabled,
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
