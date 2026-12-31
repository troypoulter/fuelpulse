import type { ExpressionSpecification } from "maplibre-gl";

/** Softer map-dot colour for dear stations (pills stay brighter at z11+). */
export const MAP_DOT_HIGH_COLOR = "#b45309";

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
const DOT_RADIUS_PRICE_SCALE: MapExpr = [
  "case",
  ["==", ["get", "freshness"], "stale"],
  0.62,
  ["==", ["get", "freshness"], "expired"],
  0.62,
  ["+", 0.52, ["*", 0.48, ["-", 1, ["coalesce", ["get", "priceSpread"], 0.5]]]],
];

const FRESH_CHEAP_TONE: MapExpr = [
  "all",
  ["==", ["get", "tone"], "cheap"],
  ["!", ["in", ["get", "freshness"], ["literal", ["stale", "expired"]]]],
];

function dotRadiusStop(labeled: number, muted: number, minCheapRadius?: number): MapExpr {
  const scaled: MapExpr = [
    "*",
    DOT_RADIUS_PRICE_SCALE,
    ["case", ["boolean", ["feature-state", "labeled"], true], labeled, muted],
  ];
  if (minCheapRadius == null) return scaled;
  return ["case", FRESH_CHEAP_TONE, ["max", minCheapRadius, scaled], scaled];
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

/** Below z8, cheap dots stay large enough that green reads over a thin halo. */
export const UNCLUSTERED_MIN_CHEAP_RADIUS_LOW_ZOOM = 3.5;

export function unclusteredCircleRadiusPaint(pillZoom: number): MapExpr {
  const min = UNCLUSTERED_MIN_CHEAP_RADIUS_LOW_ZOOM;
  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    4,
    dotRadiusStop(2.5, 1.8, min),
    6,
    dotRadiusStop(3, 2.2, min),
    7,
    dotRadiusStop(3.2, 2.3, min),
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
