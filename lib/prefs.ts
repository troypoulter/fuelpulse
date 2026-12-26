import { DEFAULT_CONSUMPTION } from "./best-sort";
import { DEFAULT_DISCOUNTS, type DiscountSettings } from "./discounts";
import {
  DEFAULT_STATION_FILTERS,
  type StationFilterState,
} from "./station-filters";

export const PREFS_STORAGE_KEY = "fuelpulse:prefs";
export const SNAPSHOT_STORAGE_PREFIX = "fuelpulse:snapshot:";
export const MANIFEST_STORAGE_KEY = "fuelpulse:snapshot:manifest";

export type ThemePreference = "light" | "dark" | "system";

export type FuelPrefs = {
  fuelType: string;
  tankSize: number;
  consumption: number;
  lastSuburb?: string;
  lastLat?: number;
  lastLng?: number;
  lastState?: string;
  theme?: ThemePreference;
  recentSuburbs: string[];
  favourites: number[];
  discounts: DiscountSettings;
  filters: StationFilterState;
  watchTargets: Record<string, number>;
  hikeWatchAlerts: boolean;
  sortBy: string;
};

export const DEFAULT_PREFS: FuelPrefs = {
  fuelType: "E10",
  tankSize: 50,
  consumption: DEFAULT_CONSUMPTION,
  theme: "system",
  recentSuburbs: [],
  favourites: [],
  discounts: DEFAULT_DISCOUNTS,
  filters: DEFAULT_STATION_FILTERS,
  watchTargets: {},
  hikeWatchAlerts: false,
  sortBy: "price",
};

function canUseStorage(): boolean {
  try {
    return typeof window !== "undefined" && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

function asDiscountSettings(value: unknown): DiscountSettings {
  if (!value || typeof value !== "object") return { ...DEFAULT_DISCOUNTS };
  const parsed = value as Partial<DiscountSettings>;
  return {
    enabled: Boolean(parsed.enabled),
    presets: Array.isArray(parsed.presets) ? parsed.presets : [],
    customByBrand:
      parsed.customByBrand && typeof parsed.customByBrand === "object"
        ? parsed.customByBrand
        : {},
  };
}

function asFilters(value: unknown): StationFilterState {
  if (!value || typeof value !== "object") return { ...DEFAULT_STATION_FILTERS };
  const parsed = value as Partial<StationFilterState>;
  return {
    brands: Array.isArray(parsed.brands) ? parsed.brands : [],
    openNow: Boolean(parsed.openNow),
    only24h: Boolean(parsed.only24h),
  };
}

function asWatchTargets(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object") return {};
  const next: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const price = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(price) && price > 0) next[key] = price;
  }
  return next;
}

export function readPrefs(): FuelPrefs {
  if (!canUseStorage()) return { ...DEFAULT_PREFS, discounts: { ...DEFAULT_DISCOUNTS }, filters: { ...DEFAULT_STATION_FILTERS } };
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_PREFS,
        discounts: { ...DEFAULT_DISCOUNTS },
        filters: { ...DEFAULT_STATION_FILTERS },
      };
    }
    const parsed = JSON.parse(raw) as Partial<FuelPrefs>;
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      tankSize: parsed.tankSize && parsed.tankSize > 0 ? parsed.tankSize : 50,
      consumption:
        parsed.consumption && parsed.consumption > 0
          ? parsed.consumption
          : DEFAULT_CONSUMPTION,
      recentSuburbs: Array.isArray(parsed.recentSuburbs)
        ? parsed.recentSuburbs.slice(0, 5)
        : [],
      favourites: Array.isArray(parsed.favourites) ? parsed.favourites : [],
      discounts: asDiscountSettings(parsed.discounts),
      filters: asFilters(parsed.filters),
      watchTargets: asWatchTargets(parsed.watchTargets),
      hikeWatchAlerts: Boolean(parsed.hikeWatchAlerts),
      sortBy: parsed.sortBy === "distance" || parsed.sortBy === "best" ? parsed.sortBy : "price",
    };
  } catch {
    return {
      ...DEFAULT_PREFS,
      discounts: { ...DEFAULT_DISCOUNTS },
      filters: { ...DEFAULT_STATION_FILTERS },
    };
  }
}

export function writePrefs(patch: Partial<FuelPrefs>): FuelPrefs {
  const next = { ...readPrefs(), ...patch };
  if (patch.lastSuburb) {
    next.recentSuburbs = [
      patch.lastSuburb,
      ...next.recentSuburbs.filter((item) => item !== patch.lastSuburb),
    ].slice(0, 5);
  }
  if (canUseStorage()) {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function toggleFavourite(stationId: number): FuelPrefs {
  const prefs = readPrefs();
  const favourites = prefs.favourites.includes(stationId)
    ? prefs.favourites.filter((id) => id !== stationId)
    : [...prefs.favourites, stationId];
  const watchTargets = { ...prefs.watchTargets };
  if (!favourites.includes(stationId)) {
    delete watchTargets[String(stationId)];
  }
  return writePrefs({ favourites, watchTargets });
}

export function setWatchTarget(stationId: number, targetPrice: number | null): FuelPrefs {
  const prefs = readPrefs();
  const watchTargets = { ...prefs.watchTargets };
  if (targetPrice == null || !Number.isFinite(targetPrice) || targetPrice <= 0) {
    delete watchTargets[String(stationId)];
  } else {
    watchTargets[String(stationId)] = Math.round(targetPrice * 10) / 10;
  }
  const favourites = prefs.favourites.includes(stationId)
    ? prefs.favourites
    : [...prefs.favourites, stationId];
  return writePrefs({ watchTargets, favourites });
}
