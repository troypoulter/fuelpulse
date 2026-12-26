export const PREFS_STORAGE_KEY = "fuelpulse:prefs";
export const SNAPSHOT_STORAGE_PREFIX = "fuelpulse:snapshot:";
export const MANIFEST_STORAGE_KEY = "fuelpulse:snapshot:manifest";

export type ThemePreference = "light" | "dark" | "system";

export type FuelPrefs = {
  fuelType: string;
  tankSize: number;
  lastSuburb?: string;
  lastLat?: number;
  lastLng?: number;
  lastState?: string;
  theme?: ThemePreference;
  recentSuburbs: string[];
  favourites: number[];
};

export const DEFAULT_PREFS: FuelPrefs = {
  fuelType: "E10",
  tankSize: 50,
  theme: "system",
  recentSuburbs: [],
  favourites: [],
};

function canUseStorage(): boolean {
  try {
    return typeof window !== "undefined" && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

export function readPrefs(): FuelPrefs {
  if (!canUseStorage()) return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<FuelPrefs>;
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      recentSuburbs: Array.isArray(parsed.recentSuburbs)
        ? parsed.recentSuburbs.slice(0, 5)
        : [],
      favourites: Array.isArray(parsed.favourites) ? parsed.favourites : [],
    };
  } catch {
    return { ...DEFAULT_PREFS };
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
  return writePrefs({ favourites });
}
