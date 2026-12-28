export const DEFAULT_CONSUMPTION = 8;

export function roundTripFuelLitres(distanceKm: number, consumptionLPer100Km: number): number {
  return (Math.max(0, distanceKm) * 2 * Math.max(0, consumptionLPer100Km)) / 100;
}

export function netTripCostDollars(options: {
  priceCents: number;
  tankSize: number;
  distanceKm: number;
  consumptionLPer100Km: number;
}): number {
  const litres =
    options.tankSize + roundTripFuelLitres(options.distanceKm, options.consumptionLPer100Km);
  return (options.priceCents / 100) * litres;
}

export function compareBestNetSavings(
  left: { priceCents: number; distanceKm: number },
  right: { priceCents: number; distanceKm: number },
  tankSize: number,
  consumptionLPer100Km: number,
): number {
  return (
    netTripCostDollars({
      priceCents: left.priceCents,
      tankSize,
      distanceKm: left.distanceKm,
      consumptionLPer100Km,
    }) -
    netTripCostDollars({
      priceCents: right.priceCents,
      tankSize,
      distanceKm: right.distanceKm,
      consumptionLPer100Km,
    })
  );
}
