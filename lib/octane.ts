export type OctaneHint = "98" | "U91";

export function octaneUpgradeHint(
  fuelType: string,
  prices: Record<string, number> | Array<{ fuelType: string; price: number }>,
): OctaneHint | null {
  const lookup = Array.isArray(prices)
    ? Object.fromEntries(prices.map((row) => [row.fuelType, row.price]))
    : prices;

  if (fuelType === "P95") {
    const p95 = lookup.P95;
    const p98 = lookup.P98;
    if (p95 !== undefined && p98 !== undefined && p98 <= p95) return "98";
  }

  if (fuelType === "E10") {
    const e10 = lookup.E10;
    const u91 = lookup.U91;
    if (e10 !== undefined && u91 !== undefined && u91 <= e10) return "U91";
  }

  return null;
}
