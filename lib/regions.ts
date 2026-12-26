import { haversineDistance } from "./utils";
import { stateFromLatLng, type AuState } from "./states";

export type RegionKey =
  | "sydney"
  | "melbourne"
  | "brisbane"
  | "adelaide"
  | "perth"
  | "canberra"
  | "hobart"
  | "darwin"
  | "regional-nsw"
  | "regional-vic"
  | "regional-qld"
  | "regional-sa"
  | "regional-wa"
  | "regional-tas"
  | "nsw"
  | "vic"
  | "qld"
  | "sa"
  | "wa"
  | "tas"
  | "act"
  | "nt";

export type PriceRegion = {
  key: RegionKey;
  label: string;
  state: AuState;
  kind: "capital" | "regional" | "state";
};

type CapitalRegion = PriceRegion & {
  lat: number;
  lng: number;
  radiusKm: number;
};

export const CAPITAL_REGIONS: CapitalRegion[] = [
  {
    key: "sydney",
    label: "Greater Sydney",
    state: "NSW",
    kind: "capital",
    lat: -33.8688,
    lng: 151.2093,
    radiusKm: 70,
  },
  {
    key: "melbourne",
    label: "Greater Melbourne",
    state: "VIC",
    kind: "capital",
    lat: -37.8136,
    lng: 144.9631,
    radiusKm: 60,
  },
  {
    key: "brisbane",
    label: "Greater Brisbane",
    state: "QLD",
    kind: "capital",
    lat: -27.4698,
    lng: 153.0251,
    radiusKm: 55,
  },
  {
    key: "adelaide",
    label: "Greater Adelaide",
    state: "SA",
    kind: "capital",
    lat: -34.9285,
    lng: 138.6007,
    radiusKm: 50,
  },
  {
    key: "perth",
    label: "Greater Perth",
    state: "WA",
    kind: "capital",
    lat: -31.9505,
    lng: 115.8605,
    radiusKm: 55,
  },
  {
    key: "canberra",
    label: "Canberra",
    state: "ACT",
    kind: "capital",
    lat: -35.2809,
    lng: 149.13,
    radiusKm: 40,
  },
  {
    key: "hobart",
    label: "Hobart",
    state: "TAS",
    kind: "capital",
    lat: -42.8821,
    lng: 147.3272,
    radiusKm: 40,
  },
  {
    key: "darwin",
    label: "Darwin",
    state: "NT",
    kind: "capital",
    lat: -12.4634,
    lng: 130.8456,
    radiusKm: 45,
  },
];

const REGIONAL_BY_STATE: Partial<Record<AuState, PriceRegion>> = {
  NSW: { key: "regional-nsw", label: "Regional NSW", state: "NSW", kind: "regional" },
  VIC: { key: "regional-vic", label: "Regional VIC", state: "VIC", kind: "regional" },
  QLD: { key: "regional-qld", label: "Regional QLD", state: "QLD", kind: "regional" },
  SA: { key: "regional-sa", label: "Regional SA", state: "SA", kind: "regional" },
  WA: { key: "regional-wa", label: "Regional WA", state: "WA", kind: "regional" },
  TAS: { key: "regional-tas", label: "Regional TAS", state: "TAS", kind: "regional" },
};

const STATE_REGIONS: Record<AuState, PriceRegion> = {
  NSW: { key: "nsw", label: "New South Wales", state: "NSW", kind: "state" },
  VIC: { key: "vic", label: "Victoria", state: "VIC", kind: "state" },
  QLD: { key: "qld", label: "Queensland", state: "QLD", kind: "state" },
  SA: { key: "sa", label: "South Australia", state: "SA", kind: "state" },
  WA: { key: "wa", label: "Western Australia", state: "WA", kind: "state" },
  TAS: { key: "tas", label: "Tasmania", state: "TAS", kind: "state" },
  ACT: { key: "act", label: "ACT", state: "ACT", kind: "state" },
  NT: { key: "nt", label: "Northern Territory", state: "NT", kind: "state" },
};

const REGIONAL_REGIONS = Object.values(REGIONAL_BY_STATE).filter(
  (region): region is PriceRegion => Boolean(region),
);

const REGION_BY_KEY = new Map<string, PriceRegion>(
  [...CAPITAL_REGIONS, ...REGIONAL_REGIONS, ...Object.values(STATE_REGIONS)].map(
    (region) => [region.key, region],
  ),
);

export const SWITCHER_REGIONS: PriceRegion[] = [
  ...CAPITAL_REGIONS,
  ...REGIONAL_REGIONS,
];

export const CYCLE_REGION_OPTIONS: PriceRegion[] = [
  ...SWITCHER_REGIONS,
  STATE_REGIONS.NT,
];

export function regionByKey(key: string | null | undefined): PriceRegion | null {
  if (!key) return null;
  return REGION_BY_KEY.get(key) ?? null;
}

export function stateRegion(state: AuState): PriceRegion {
  return STATE_REGIONS[state];
}

export function classifyRegion(lat: number, lng: number, stateHint?: string | null): PriceRegion {
  const state = (stateHint?.toUpperCase() as AuState | undefined) ?? stateFromLatLng(lat, lng);
  for (const capital of CAPITAL_REGIONS) {
    if (capital.state !== state && capital.key !== "canberra") continue;
    if (haversineDistance(lat, lng, capital.lat, capital.lng) <= capital.radiusKm) {
      return capital;
    }
  }
  if (state === "ACT") return CAPITAL_REGIONS.find((region) => region.key === "canberra")!;
  if (state === "NT") {
    const darwin = CAPITAL_REGIONS.find((region) => region.key === "darwin")!;
    if (haversineDistance(lat, lng, darwin.lat, darwin.lng) <= darwin.radiusKm) return darwin;
    return STATE_REGIONS.NT;
  }
  return REGIONAL_BY_STATE[state] ?? STATE_REGIONS[state] ?? STATE_REGIONS.NSW;
}

export function fallbackRegionKeys(region: PriceRegion): RegionKey[] {
  const keys: RegionKey[] = [region.key];
  if (region.kind !== "state") keys.push(stateRegion(region.state).key);
  return keys;
}

export function stationInRegion(
  lat: number,
  lng: number,
  state: string | null | undefined,
  region: PriceRegion,
): boolean {
  const classified = classifyRegion(lat, lng, state);
  if (region.kind === "state") return classified.state === region.state;
  return classified.key === region.key;
}

const STATE_ANCHORS: Record<AuState, { lat: number; lng: number }> = {
  NSW: { lat: -33.8688, lng: 151.2093 },
  VIC: { lat: -37.8136, lng: 144.9631 },
  QLD: { lat: -27.4698, lng: 153.0251 },
  SA: { lat: -34.9285, lng: 138.6007 },
  WA: { lat: -31.9505, lng: 115.8605 },
  TAS: { lat: -42.8821, lng: 147.3272 },
  ACT: { lat: -35.2809, lng: 149.13 },
  NT: { lat: -12.4634, lng: 130.8456 },
};

export function regionAnchor(region: PriceRegion): { lat: number; lng: number } {
  const capital = CAPITAL_REGIONS.find((entry) => entry.key === region.key);
  if (capital) return { lat: capital.lat, lng: capital.lng };
  const stateCapital = CAPITAL_REGIONS.find((entry) => entry.state === region.state);
  if (stateCapital) return { lat: stateCapital.lat, lng: stateCapital.lng };
  return STATE_ANCHORS[region.state];
}

export function closestHistoryRegion(
  lat: number,
  lng: number,
  availableKeys: readonly string[],
): PriceRegion | null {
  const available = availableKeys
    .map((key) => regionByKey(key))
    .filter((region): region is PriceRegion => region != null);
  if (available.length === 0) return null;

  const classified = classifyRegion(lat, lng);
  const exact = available.find((region) => region.key === classified.key);
  if (exact) return exact;

  const sameState = available.filter((region) => region.state === classified.state);
  const pool = sameState.length > 0 ? sameState : available;
  return pool
    .slice()
    .sort((left, right) => {
      const leftAnchor = regionAnchor(left);
      const rightAnchor = regionAnchor(right);
      return (
        haversineDistance(lat, lng, leftAnchor.lat, leftAnchor.lng) -
        haversineDistance(lat, lng, rightAnchor.lat, rightAnchor.lng)
      );
    })[0] ?? null;
}

export function historyRegionOptions(
  availableKeys: readonly string[] | null | undefined,
): PriceRegion[] {
  if (!availableKeys) return [];
  const allowed = new Set(availableKeys);
  const listed = CYCLE_REGION_OPTIONS.filter((region) => allowed.has(region.key));
  const extras = availableKeys
    .map((key) => regionByKey(key))
    .filter(
      (region): region is PriceRegion =>
        region != null && !listed.some((entry) => entry.key === region.key),
    );
  return [...listed, ...extras];
}
