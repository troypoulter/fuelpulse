export type WatchTarget = {
  stationId: number;
  targetPrice: number;
};

export type PriceAlert = {
  id: string;
  kind: "drop" | "hike";
  title: string;
  body: string;
};

export function evaluateWatchlistAlerts(options: {
  favourites: number[];
  targets: Record<string, number>;
  stations: Array<{ id: number; name: string; price: number }>;
}): PriceAlert[] {
  const byId = new Map(options.stations.map((station) => [station.id, station]));
  const alerts: PriceAlert[] = [];

  for (const stationId of options.favourites) {
    const target = options.targets[String(stationId)];
    const station = byId.get(stationId);
    if (target == null || !station) continue;
    if (station.price <= target) {
      alerts.push({
        id: `drop-${stationId}-${target}`,
        kind: "drop",
        title: "Price drop",
        body: `${station.name} is ${station.price.toFixed(1)}c, under your ${target.toFixed(1)}c alert`,
      });
    }
  }

  return alerts;
}

export function hikeAlert(state: string, jumpedShare: number): PriceAlert {
  return {
    id: `hike-${state}`,
    kind: "hike",
    title: "Hike Watch",
    body: `${Math.round(jumpedShare * 100)}% of ${state} stations jumped well above the median`,
  };
}
