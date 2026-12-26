export const AU_STATES = [
  "NSW",
  "ACT",
  "TAS",
  "WA",
  "VIC",
  "QLD",
  "SA",
  "NT",
] as const;

export type AuState = (typeof AU_STATES)[number];

export const ACTIVE_STATES: AuState[] = ["NSW", "ACT", "TAS", "WA"];
export const UPCOMING_STATES: AuState[] = ["VIC", "QLD", "SA", "NT"];

export const STATE_NEIGHBOURS: Record<AuState, AuState[]> = {
  NSW: ["ACT", "VIC", "QLD"],
  ACT: ["NSW"],
  TAS: ["VIC"],
  WA: ["SA", "NT"],
  VIC: ["NSW", "SA", "TAS"],
  QLD: ["NSW", "NT"],
  SA: ["WA", "VIC", "QLD", "NT"],
  NT: ["WA", "SA", "QLD"],
};

export function isAuState(value: string | null | undefined): value is AuState {
  return Boolean(value && (AU_STATES as readonly string[]).includes(value));
}

export function parseStateParam(value: string | null | undefined): AuState | null {
  if (!value) return null;
  const normalized = value.trim().toUpperCase();
  return isAuState(normalized) ? normalized : null;
}

const STATE_BOXES: Array<{
  state: AuState;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}> = [
  { state: "TAS", minLat: -43.8, maxLat: -39.5, minLng: 143.5, maxLng: 148.6 },
  { state: "ACT", minLat: -35.95, maxLat: -35.1, minLng: 148.7, maxLng: 149.45 },
  { state: "VIC", minLat: -39.2, maxLat: -33.9, minLng: 140.9, maxLng: 150.1 },
  { state: "NSW", minLat: -37.6, maxLat: -28.1, minLng: 140.9, maxLng: 153.7 },
  { state: "QLD", minLat: -29.2, maxLat: -9.0, minLng: 137.9, maxLng: 153.7 },
  { state: "SA", minLat: -38.1, maxLat: -25.9, minLng: 129.0, maxLng: 141.1 },
  { state: "NT", minLat: -26.1, maxLat: -10.9, minLng: 129.0, maxLng: 138.1 },
  { state: "WA", minLat: -35.2, maxLat: -13.5, minLng: 112.9, maxLng: 129.1 },
];

export function stateFromLatLng(lat: number, lng: number): AuState {
  for (const box of STATE_BOXES) {
    if (
      lat >= box.minLat &&
      lat <= box.maxLat &&
      lng >= box.minLng &&
      lng <= box.maxLng
    ) {
      return box.state;
    }
  }
  return "NSW";
}

export function statesOverlappingBounds(bounds: {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}): AuState[] {
  const matches = STATE_BOXES.filter(
    (box) =>
      bounds.minLat <= box.maxLat &&
      bounds.maxLat >= box.minLat &&
      bounds.minLng <= box.maxLng &&
      bounds.maxLng >= box.minLng,
  ).map((box) => box.state);

  if (matches.length > 0) return matches;
  return [stateFromLatLng((bounds.minLat + bounds.maxLat) / 2, (bounds.minLng + bounds.maxLng) / 2)];
}

export function isOutsideCoverage(lat: number, lng: number): boolean {
  const state = stateFromLatLng(lat, lng);
  return !ACTIVE_STATES.includes(state) && !UPCOMING_STATES.includes(state);
}

export const SNAPSHOT_STATES: AuState[] = [...AU_STATES];
