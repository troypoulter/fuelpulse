import type { ExpressionSpecification } from "maplibre-gl";

/** Map dot colour for dear stations (pills stay brighter at z11+). */
export const MAP_DOT_HIGH_COLOR = "#d97706";

/** Saturated green for cheap stations on the map. */
export const MAP_DOT_CHEAP_COLOR = "#10b981";

/** Fresh cheap dots draw ~40% larger so green reads without shrinking other stations. */
export const CHEAP_DOT_RADIUS_MULTIPLIER = 1.4;

type MapExpr = ExpressionSpecification;

export function priceRange(prices: number[]): { min: number; max: number } {
  if (prices.length === 0) return { min: 0, max: 0 };
  let min = prices[0]!;
  let max = prices[0]!;
  for (const price of prices) {
    if (price < min) min = price;
    if (price > max) max = price;
  }
  return { min, max };
}

/** 0 = cheapest in the set, 1 = dearest. */
export function priceSpread01(price: number, min: number, max: number): number {
  if (!Number.isFinite(price)) return 0.5;
  const span = max - min;
  if (span <= 0.05) return 0;
  return Math.min(1, Math.max(0, (price - min) / span));
}

/** Higher values draw above (MapLibre circle-sort-key). */
export function mapDotSortKey(options: { pinPriority: number; price: number }): number {
  return options.pinPriority * 10_000 + (1_000 - options.price);
}

/** MapLibre requires ["zoom"] only inside a top-level interpolate/step. */
const FRESH_CHEAP_TONE: MapExpr = [
  "all",
  ["==", ["get", "tone"], "cheap"],
  ["!", ["in", ["get", "freshness"], ["literal", ["stale", "expired"]]]],
];

function dotRadiusStop(labeled: number, muted: number): MapExpr {
  const base: MapExpr = ["case", ["boolean", ["feature-state", "labeled"], true], labeled, muted];
  return ["case", FRESH_CHEAP_TONE, ["*", CHEAP_DOT_RADIUS_MULTIPLIER, base], base];
}

function dotStrokeStop(cheapWidth: number): MapExpr {
  return [
    "case",
    ["boolean", ["feature-state", "hasPill"], false],
    0,
    ["==", ["get", "tone"], "cheap"],
    cheapWidth,
    ["==", ["get", "tone"], "high"],
    0,
    1,
  ];
}

/** Larger radii only below z6; z6+ matches main. */
export function unclusteredCircleRadiusPaint(pillZoom: number): MapExpr {
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    3,
    dotRadiusStop(4, 3),
    4,
    dotRadiusStop(4, 3),
    5,
    dotRadiusStop(2.5, 1.8),
    6,
    dotRadiusStop(3, 2.2),
    9,
    dotRadiusStop(5, 3.2),
    pillZoom,
    dotRadiusStop(8, 4.5),
    14,
    dotRadiusStop(8, 5),
  ];
}

export function unclusteredCircleStrokeWidthPaint(): MapExpr {
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    4,
    dotStrokeStop(0.5),
    7,
    dotStrokeStop(1),
    8,
    dotStrokeStop(2),
    14,
    dotStrokeStop(2),
  ];
}

/** Broad-view opacity below z6 (matches inline case at z6+). */
export function unclusteredCircleOpacityPaint(): MapExpr {
  const broad: MapExpr = [
    "case",
    ["boolean", ["feature-state", "hasPill"], false],
    0,
    ["!", ["boolean", ["feature-state", "labeled"], true]],
    1,
    ["==", ["get", "closed"], 1],
    1,
    ["==", ["get", "freshness"], "stale"],
    1,
    ["==", ["get", "freshness"], "expired"],
    1,
    1,
  ];
  const normal: MapExpr = [
    "case",
    ["boolean", ["feature-state", "hasPill"], false],
    0,
    ["!", ["boolean", ["feature-state", "labeled"], true]],
    0.42,
    ["==", ["get", "closed"], 1],
    0.45,
    ["==", ["get", "freshness"], "stale"],
    0.55,
    ["==", ["get", "freshness"], "expired"],
    0.55,
    1,
  ];
  return ["step", ["zoom"], broad, 6, normal];
}
