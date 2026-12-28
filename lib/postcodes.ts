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
let rowMatches: PostcodeMatch[] = [];
let localitiesPerPostcode = new Map<string, number>();
/** Row indices keyed by first 2–3 lowercase suburb letters. */
let suburbPrefixIndex = new Map<string, number[]>();
/** Row indices keyed by postcode prefix (2–4 digits). */
let postcodePrefixIndex = new Map<string, number[]>();
const popularPrimaryKey = new Map<string, string>();

let loadPromise: Promise<void> | null = null;
let loaded = false;

export const POPULAR_NSW_SEARCHES = [
  { label: "Sydney CBD", query: "Sydney 2000" },
  { label: "Parramatta", query: "Parramatta 2150" },
  { label: "Hornsby", query: "Hornsby 2077" },
  { label: "Bondi", query: "Bondi 2026" },
  { label: "Newcastle", query: "Newcastle 2300" },
] as const;

const SECONDARY_SUBURB_WORDS = new Set([
  "heights",
  "north",
  "south",
  "east",
  "west",
  "upper",
  "lower",
  "central",
  "junction",
  "hills",
  "vale",
  "bay",
  "beach",
  "grove",
  "park",
]);

function indexRows(nextRows: PostcodeRow[]): void {
  rows = nextRows;
  suburbPrefixIndex = new Map();
  postcodePrefixIndex = new Map();
  rowMatches = nextRows.map(([postcode, suburb, state, lat, lng]) => ({
    postcode,
    suburb,
    state,
    lat,
    lng,
    label: formatLocationLabel({ suburb, state, postcode }),
  }));
  localitiesPerPostcode = nextRows.reduce((counts, [postcode]) => {
    counts.set(postcode, (counts.get(postcode) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());

  popularPrimaryKey.clear();
  for (const item of POPULAR_NSW_SEARCHES) {
    const [suburb, postcode] = item.query.split(" ");
    if (postcode && suburb) {
      popularPrimaryKey.set(`${postcode}:${suburb.toLowerCase()}`, item.query);
    }
  }

  nextRows.forEach((row, index) => {
    const suburb = row[1].toLowerCase();
    for (let len = 1; len <= Math.min(3, suburb.length); len += 1) {
      const key = suburb.slice(0, len);
      const bucket = suburbPrefixIndex.get(key);
      if (bucket) bucket.push(index);
      else suburbPrefixIndex.set(key, [index]);
    }

    const postcode = row[0];
    for (let len = 1; len <= postcode.length; len += 1) {
      const key = postcode.slice(0, len);
      const bucket = postcodePrefixIndex.get(key);
      if (bucket) bucket.push(index);
      else postcodePrefixIndex.set(key, [index]);
    }
  });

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

export function formatLocationLabel(
  match: Pick<PostcodeMatch, "suburb" | "state" | "postcode">,
): string {
  return `${match.suburb} ${match.state} ${match.postcode}`;
}

export function getAllPostcodes(): PostcodeMatch[] {
  return rowMatches;
}

function scoreMatch(row: PostcodeMatch, query: string, numeric: boolean): number {
  const suburb = row.suburb.toLowerCase();
  const postcode = row.postcode;
  let score = 0;

  if (numeric) {
    if (postcode === query) score += 100;
    else if (postcode.startsWith(query)) score += 70;
    else return -1;

    if (postcode === query && query.length === 4) {
      const popularKey = `${postcode}:${suburb}`;
      if (popularPrimaryKey.has(popularKey)) score += 45;
      const wordCount = suburb.split(/\s+/).length;
      if (wordCount === 1) score += 12;
      else score -= (wordCount - 1) * 10;
      score -= Math.max(0, suburb.length - 10);
    }
  } else if (suburb === query) {
    score += 100;
  } else if (suburb.startsWith(query)) {
    score += 80;
    score -= Math.min(24, Math.max(0, suburb.length - query.length));
    const words = suburb.split(/\s+/);
    if (words.length > 1) {
      score -= (words.length - 1) * 14;
      const secondary = words.slice(1);
      for (const word of secondary) {
        if (SECONDARY_SUBURB_WORDS.has(word)) score -= 8;
      }
    }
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

function candidateIndices(trimmed: string, numeric: boolean): number[] | null {
  if (!loaded || rows.length === 0) return null;

  if (numeric) {
    const len = Math.min(4, trimmed.length);
    const key = trimmed.slice(0, len);
    return postcodePrefixIndex.get(key) ?? null;
  }

  const normalized = trimmed.toLowerCase();
  const len = Math.min(3, normalized.length);
  const key = normalized.slice(0, len);
  return suburbPrefixIndex.get(key) ?? null;
}

function uniqueIndices(indices: number[]): number[] {
  if (indices.length <= 1) return indices;
  return [...new Set(indices)];
}

function rankMatches(
  entries: { row: PostcodeMatch; score: number }[],
  limit: number,
): PostcodeMatch[] {
  return entries
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.row.state === "NSW" && b.row.state !== "NSW") return -1;
      if (b.row.state === "NSW" && a.row.state !== "NSW") return 1;
      const aWords = a.row.suburb.split(/\s+/).length;
      const bWords = b.row.suburb.split(/\s+/).length;
      if (aWords !== bWords) return aWords - bWords;
      return a.row.label.localeCompare(b.row.label);
    })
    .slice(0, limit)
    .map((entry) => entry.row);
}

export function searchPostcodes(query: string, limit = 8): PostcodeMatch[] {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return [];
  }

  const numeric = /^\d+$/.test(trimmed);
  const normalized = trimmed.toLowerCase();

  const indices = candidateIndices(trimmed, numeric);
  const pool =
    indices === null ? rowMatches : uniqueIndices(indices).map((index) => rowMatches[index]!);

  const entries = pool
    .map((row) => ({
      row,
      score: scoreMatch(row, numeric ? trimmed : normalized, numeric),
    }))
    .filter((entry) => entry.score >= 0);

  return rankMatches(entries, limit);
}

export type GeoBounds = {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
};

const MIN_AREA_PAD_DEG = 0.025;

export function boundsAroundPoint(lat: number, lng: number, padDeg = 0.04): GeoBounds {
  return {
    minLat: lat - padDeg,
    maxLat: lat + padDeg,
    minLng: lng - padDeg,
    maxLng: lng + padDeg,
  };
}

export function boundsForPostcodeMatch(match: PostcodeMatch): GeoBounds {
  const area = rowMatches.filter(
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
  return rowMatches.find((row) => row.label.toLowerCase() === normalized);
}

export function resolvePopularSearch(query: string): PostcodeMatch | undefined {
  const [suburb, postcode] = query.split(" ");
  return (
    searchPostcodes(postcode ?? query, 20).find(
      (row) =>
        row.state === "NSW" &&
        row.postcode === postcode &&
        row.suburb.toLowerCase() === (suburb ?? "").toLowerCase(),
    ) ?? searchPostcodes(query, 1)[0]
  );
}

/** Measure search throughput for perf regressions (loads data if needed). */
export async function measureSearchThroughput(sampleQueries: string[]): Promise<{
  totalMs: number;
  queries: number;
}> {
  await loadPostcodes();
  const start = performance.now();
  for (const query of sampleQueries) {
    searchPostcodes(query, 8);
  }
  return {
    totalMs: performance.now() - start,
    queries: sampleQueries.length,
  };
}
