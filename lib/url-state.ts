import { BRAND_IDS, type BrandId } from "./brands";
import { DEFAULT_PREFS } from "./prefs";
import { SYDNEY_SEARCH } from "./search-defaults";
import type { StationFilterState } from "./station-filters";
import { parseHistoryDays } from "./verdict";

export const MAP_FUEL_CODES = ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"] as const;

export type MapFuelCode = (typeof MAP_FUEL_CODES)[number];

export type AppTab = "map" | "list" | "trends" | "saved";

export type AppUrlState = {
  tab: AppTab;
  fuel: MapFuelCode;
  station?: number;
  lat?: number;
  lng?: number;
  z?: number;
  q?: string;
  brands: BrandId[];
  truePrice: boolean;
  tank: number;
  eff: number;
  sort: "price" | "distance" | "best";
  open: boolean;
  h24: boolean;
  area?: string;
  range: 30 | 90;
};

export const DEFAULT_APP_URL_STATE: AppUrlState = {
  tab: "map",
  fuel: DEFAULT_PREFS.fuelType as MapFuelCode,
  brands: [],
  truePrice: false,
  tank: DEFAULT_PREFS.tankSize,
  eff: DEFAULT_PREFS.consumption,
  sort: "price",
  open: false,
  h24: false,
  range: 90,
};

const BRAND_ID_SET = new Set<string>(BRAND_IDS);
const TAB_SET = new Set<string>(["map", "list", "trends", "saved"]);
const SORT_SET = new Set<string>(["price", "distance", "best"]);
const ROUND_COORD = 10_000;
const ROUND_ZOOM = 10;

function roundCoord(value: number): number {
  return Math.round(value * ROUND_COORD) / ROUND_COORD;
}

function roundZoom(value: number): number {
  return Math.round(value * ROUND_ZOOM) / ROUND_ZOOM;
}

function asString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.length > 0) {
    const parsed = Number.parseFloat(value.replaceAll('"', ""));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asFlag(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "1" || normalized === "true" || normalized === "yes";
  }
  return false;
}

function parseFuel(value: unknown): MapFuelCode | undefined {
  const raw = asString(value)?.toUpperCase();
  if (!raw) return undefined;
  return MAP_FUEL_CODES.includes(raw as MapFuelCode) ? (raw as MapFuelCode) : undefined;
}

/** URL fuel wins when present; otherwise use saved prefs; otherwise app default. */
export function resolveVisitorFuel(
  urlSearch: Record<string, unknown>,
  storedFuelType: string,
): MapFuelCode {
  const fromUrl =
    parseFuel(urlSearch.fuel) ?? parseFuel(urlSearch.fuelType) ?? parseFuel(urlSearch.fueltype);
  if (fromUrl) return fromUrl;
  return parseFuel(storedFuelType) ?? DEFAULT_APP_URL_STATE.fuel;
}

function parseTab(value: unknown): AppTab | undefined {
  const raw = asString(value)?.toLowerCase();
  if (!raw || !TAB_SET.has(raw)) return undefined;
  return raw as AppTab;
}

function parseSort(value: unknown): AppUrlState["sort"] | undefined {
  const raw = asString(value)?.toLowerCase();
  if (!raw || !SORT_SET.has(raw)) return undefined;
  return raw as AppUrlState["sort"];
}

function parseBrandToken(token: string): BrandId | undefined {
  const normalized = token.trim().toLowerCase().replace(/\s+/g, "-");
  if (BRAND_ID_SET.has(normalized)) return normalized as BrandId;
  const alias: Record<string, BrandId> = {
    ampol: "ampol",
    bp: "bp",
    shell: "shell",
    coles: "coles",
    "coles-express": "coles",
    "7-eleven": "seven-eleven",
    "eg-ampol": "eg-ampol",
    costco: "costco",
    liberty: "liberty",
    united: "united",
    metro: "metro",
    independent: "independent",
    otr: "otr",
    puma: "puma",
  };
  return alias[normalized];
}

function parseBrands(value: unknown): BrandId[] | undefined {
  const raw = asString(value);
  if (!raw) return undefined;
  const brands = raw
    .split(",")
    .map(parseBrandToken)
    .filter((id): id is BrandId => id !== undefined);
  return brands;
}

function parseRange(value: unknown): 30 | 90 | undefined {
  const raw = asString(value)?.toLowerCase();
  if (!raw) {
    const days = asNumber(value);
    if (days === 30 || days === 90) return days;
    return undefined;
  }
  if (raw === "30d" || raw === "30") return 30;
  if (raw === "90d" || raw === "90") return 90;
  return undefined;
}

function parseStation(value: unknown): number | undefined {
  const raw = asNumber(value);
  if (raw === undefined || raw <= 0 || !Number.isInteger(raw)) return undefined;
  return raw;
}

function isAustraliaViewport(lat: number, lng: number): boolean {
  return lat >= -44 && lat <= -9 && lng >= 112 && lng <= 154;
}

/** Parse raw router search into validated app URL state (unknown keys ignored). */
export function parseAppUrlSearch(search: Record<string, unknown>): AppUrlState {
  const next: AppUrlState = { ...DEFAULT_APP_URL_STATE };

  const tab = parseTab(search.tab);
  if (tab) next.tab = tab;

  const fuel = parseFuel(search.fuel) ?? parseFuel(search.fuelType) ?? parseFuel(search.fueltype);
  if (fuel) next.fuel = fuel;

  const lat = asNumber(search.lat) ?? asNumber(search.latitude);
  const lng = asNumber(search.lng) ?? asNumber(search.long) ?? asNumber(search.longitude);
  if (lat !== undefined && lng !== undefined && isAustraliaViewport(lat, lng)) {
    next.lat = roundCoord(lat);
    next.lng = roundCoord(lng);
  } else {
    next.lat = undefined;
    next.lng = undefined;
  }

  const z = asNumber(search.z) ?? asNumber(search.zoom);
  if (z !== undefined && z >= 3 && z <= 20) {
    next.z = roundZoom(z);
  }

  const q = asString(search.q) ?? asString(search.location) ?? asString(search.suburb);
  if (q) next.q = q.slice(0, 120);

  const station = parseStation(search.station);
  if (station !== undefined) next.station = station;

  const brands = parseBrands(search.brands);
  if (brands) next.brands = brands;

  if (asFlag(search.truePrice)) next.truePrice = true;

  const tank = asNumber(search.tank) ?? asNumber(search.tankSize);
  if (tank !== undefined && tank >= 10 && tank <= 200) next.tank = Math.round(tank);

  const eff = asNumber(search.eff) ?? asNumber(search.consumption);
  if (eff !== undefined && eff >= 4 && eff <= 30) next.eff = eff;

  const sort = parseSort(search.sort) ?? parseSort(search.sortBy);
  if (sort) next.sort = sort;

  if (asFlag(search.open) || asFlag(search.openNow)) next.open = true;
  if (asFlag(search.h24) || asFlag(search.only24h)) next.h24 = true;

  const area = asString(search.area) ?? asString(search.region);
  if (area && /^[a-z0-9-]{2,64}$/i.test(area)) {
    next.area = area.toLowerCase();
  }

  const range = parseRange(search.range) ?? parseRange(search.days);
  if (range) next.range = range;

  return next;
}

export function filtersFromUrlState(state: AppUrlState): StationFilterState {
  return {
    brands: [...state.brands],
    openNow: state.open,
    only24h: state.h24,
  };
}

export function urlStateHasViewport(state: AppUrlState): boolean {
  return state.lat !== undefined && state.lng !== undefined;
}

function nearDefaultViewport(state: AppUrlState): boolean {
  if (state.lat === undefined || state.lng === undefined) return true;
  const latClose = Math.abs(state.lat - SYDNEY_SEARCH.lat) < 0.01;
  const lngClose = Math.abs(state.lng - SYDNEY_SEARCH.long) < 0.01;
  const zClose = (state.z ?? 13) >= 12.5 && (state.z ?? 13) <= 13.5;
  return latClose && lngClose && zClose;
}

export function serializeAppUrlSearch(
  state: AppUrlState,
): Record<string, string | number | undefined> {
  const out: Record<string, string | number | undefined> = {};

  if (state.tab !== DEFAULT_APP_URL_STATE.tab) out.tab = state.tab;
  if (state.fuel !== DEFAULT_APP_URL_STATE.fuel) out.fuel = state.fuel;
  if (state.station !== undefined) out.station = state.station;

  if (state.lat !== undefined && state.lng !== undefined && !nearDefaultViewport(state)) {
    out.lat = state.lat;
    out.lng = state.lng;
    if (state.z !== undefined && Math.abs(state.z - 13) > 0.05) {
      out.z = state.z;
    }
  } else if (state.lat !== undefined && state.lng !== undefined) {
    // Shared station or suburb away from Sydney default still needs coords.
    if (state.station !== undefined || state.q) {
      out.lat = state.lat;
      out.lng = state.lng;
      if (state.z !== undefined && Math.abs(state.z - 13) > 0.05) out.z = state.z;
    }
  }

  if (state.q && state.q !== SYDNEY_SEARCH.location && state.q !== "Near you") {
    out.q = state.q;
  }

  if (state.brands.length > 0) {
    out.brands = state.brands.join(",");
  }
  if (state.truePrice) out.truePrice = "1";
  if (state.tank !== DEFAULT_APP_URL_STATE.tank) out.tank = state.tank;
  if (state.eff !== DEFAULT_APP_URL_STATE.eff) out.eff = state.eff;
  if (state.sort !== DEFAULT_APP_URL_STATE.sort) out.sort = state.sort;
  if (state.open) out.open = "1";
  if (state.h24) out.h24 = "1";
  if (state.area) out.area = state.area;
  if (state.range !== DEFAULT_APP_URL_STATE.range) {
    out.range = state.range === 30 ? "30d" : "90d";
  }

  return out;
}

export function appUrlStateFromRuntime(input: {
  tab: AppTab;
  fuelType: string;
  stationId: number | null;
  lat: number;
  lng: number;
  zoom?: number;
  location: string;
  filters: StationFilterState;
  truePrice: boolean;
  tankSize: number;
  consumption: number;
  sortBy: string;
  area?: string | null;
  range: 30 | 90;
}): AppUrlState {
  const fuel = parseFuel(input.fuelType) ?? DEFAULT_APP_URL_STATE.fuel;
  const sort = parseSort(input.sortBy) ?? DEFAULT_APP_URL_STATE.sort;
  return {
    tab: input.tab,
    fuel,
    station: input.stationId ?? undefined,
    lat: roundCoord(input.lat),
    lng: roundCoord(input.lng),
    z: input.zoom !== undefined ? roundZoom(input.zoom) : undefined,
    q: input.location,
    brands: [...input.filters.brands],
    truePrice: input.truePrice,
    tank: input.tankSize,
    eff: input.consumption,
    sort,
    open: input.filters.openNow,
    h24: input.filters.only24h,
    area: input.area ?? undefined,
    range: parseHistoryDays(input.range),
  };
}

export function legacySearchToAppUrl(search: Record<string, unknown>): AppUrlState {
  return parseAppUrlSearch(search);
}

/** Full validated search object for TanStack Router links and navigation. */
export function appSearch(overrides: Record<string, unknown> = {}): AppUrlState {
  return parseAppUrlSearch(overrides);
}

export function sydneyAppSearch(): AppUrlState {
  return appSearch({
    lat: SYDNEY_SEARCH.lat,
    lng: SYDNEY_SEARCH.long,
    fuel: SYDNEY_SEARCH.fuelType,
    q: SYDNEY_SEARCH.location,
    tank: SYDNEY_SEARCH.tankSize,
    sort: SYDNEY_SEARCH.sortBy,
  });
}
