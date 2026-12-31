/** Softer map-dot colour for dear stations (pills stay brighter at z11+). */
export const MAP_DOT_HIGH_COLOR = "#b45309";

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
