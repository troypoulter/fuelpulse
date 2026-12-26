export type PostcodeRow = [string, string, string, number, number];

export type PostcodeMatch = {
  postcode: string;
  suburb: string;
  state: string;
  lat: number;
  lng: number;
  label: string;
};

let rows: PostcodeRow[] = [];
let localitiesPerPostcode = new Map<string, number>();
let loadPromise: Promise<void> | null = null;
let loaded = false;

function indexRows(nextRows: PostcodeRow[]): void {
  rows = nextRows;
  localitiesPerPostcode = nextRows.reduce((counts, [postcode]) => {
    counts.set(postcode, (counts.get(postcode) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());
  loaded = true;
}

export function postcodesReady(): boolean {
  return loaded;
}

export async function loadPostcodes(): Promise<void> {
  if (loaded) return;
  if (!loadPromise) {
    loadPromise = (async () => {
      const mod = await import("@/src/data/au-postcodes.json");
      indexRows((mod.default ?? mod) as PostcodeRow[]);
    })();
  }
  await loadPromise;
}

export function prefetchPostcodes(): void {
  void loadPostcodes();
}

function scheduleIdlePrefetch(): void {
  if (typeof window === "undefined") return;
  const start = () => {
    prefetchPostcodes();
  };
  const idle = window.requestIdleCallback;
  if (typeof idle === "function") {
    idle(start, { timeout: 1500 });
    return;
  }
  window.setTimeout(start, 1);
}

scheduleIdlePrefetch();

export function formatLocationLabel(match: Pick<PostcodeMatch, "suburb" | "state" | "postcode">): string {
  return `${match.suburb} ${match.state} ${match.postcode}`;
}

export function getAllPostcodes(): PostcodeMatch[] {
  return rows.map(([postcode, suburb, state, lat, lng]) => ({
    postcode,
    suburb,
    state,
    lat,
    lng,
    label: formatLocationLabel({ suburb, state, postcode }),
  }));
}

function scoreMatch(row: PostcodeMatch, query: string, numeric: boolean): number {
  const suburb = row.suburb.toLowerCase();
  const postcode = row.postcode;
  let score = 0;

  if (numeric) {
    if (postcode === query) score += 100;
    else if (postcode.startsWith(query)) score += 70;
    else return -1;
  } else if (suburb === query) {
    score += 100;
  } else if (suburb.startsWith(query)) {
    score += 80;
  } else if (suburb.includes(query)) {
    score += 40;
  } else if (postcode.startsWith(query)) {
    score += 30;
  } else {
    return -1;
  }

  if (row.state === "NSW" || row.state === "ACT") {
    score += 25;
  } else if (row.state === "TAS" || row.state === "WA") {
    score += 15;
  }

  // Delivery-area postcodes usually cover several localities; PO-box codes
  // are often a single suburb and should rank below the live suburb match.
  score += Math.min(localitiesPerPostcode.get(row.postcode) ?? 1, 8);

  return score;
}

export function searchPostcodes(query: string, limit = 8): PostcodeMatch[] {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return [];
  }

  const normalized = trimmed.toLowerCase();
  const numeric = /^\d+$/.test(trimmed);

  return getAllPostcodes()
    .map((row) => ({ row, score: scoreMatch(row, numeric ? trimmed : normalized, numeric) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.row.state === "NSW" && b.row.state !== "NSW") return -1;
      if (b.row.state === "NSW" && a.row.state !== "NSW") return 1;
      return a.row.label.localeCompare(b.row.label);
    })
    .slice(0, limit)
    .map((entry) => entry.row);
}

export type GeoBounds = {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
};

const MIN_AREA_PAD_DEG = 0.025;

export function boundsAroundPoint(
  lat: number,
  lng: number,
  padDeg = 0.04,
): GeoBounds {
  return {
    minLat: lat - padDeg,
    maxLat: lat + padDeg,
    minLng: lng - padDeg,
    maxLng: lng + padDeg,
  };
}

export function boundsForPostcodeMatch(match: PostcodeMatch): GeoBounds {
  const area = getAllPostcodes().filter(
    (row) => row.postcode === match.postcode && row.state === match.state,
  );
  const points = area.length > 0 ? area : [match];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const point of points) {
    minLat = Math.min(minLat, point.lat);
    maxLat = Math.max(maxLat, point.lat);
    minLng = Math.min(minLng, point.lng);
    maxLng = Math.max(maxLng, point.lng);
  }

  const latPad = Math.max(MIN_AREA_PAD_DEG, (maxLat - minLat) * 0.2);
  const lngPad = Math.max(MIN_AREA_PAD_DEG, (maxLng - minLng) * 0.2);
  return {
    minLat: minLat - latPad,
    maxLat: maxLat + latPad,
    minLng: minLng - lngPad,
    maxLng: maxLng + lngPad,
  };
}

export function findPostcodeByLabel(label: string): PostcodeMatch | undefined {
  const normalized = label.trim().toLowerCase();
  return getAllPostcodes().find((row) => row.label.toLowerCase() === normalized);
}

export const POPULAR_NSW_SEARCHES = [
  { label: "Sydney CBD", query: "Sydney 2000" },
  { label: "Parramatta", query: "Parramatta 2150" },
  { label: "Hornsby", query: "Hornsby 2077" },
  { label: "Bondi", query: "Bondi 2026" },
  { label: "Newcastle", query: "Newcastle 2300" },
] as const;

export function resolvePopularSearch(query: string): PostcodeMatch | undefined {
  const [suburb, postcode] = query.split(" ");
  return searchPostcodes(postcode ?? query, 20).find(
    (row) =>
      row.state === "NSW" &&
      row.postcode === postcode &&
      row.suburb.toLowerCase() === (suburb ?? "").toLowerCase(),
  ) ?? searchPostcodes(query, 1)[0];
}
