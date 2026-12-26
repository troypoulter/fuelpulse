import type { FeedSnapshot } from "./types";

export type StationReportedFuels = {
  stationCode: string;
  fuels: string[];
};

export const COMPLETE_REFRESH_MIN_RATIO = 0.5;

export function isCompleteProviderRefresh(options: {
  fetchedStationCount: number;
  existingActiveStationCount: number;
}): boolean {
  if (options.fetchedStationCount <= 0) return false;
  if (options.existingActiveStationCount <= 0) return true;
  return (
    options.fetchedStationCount >=
    options.existingActiveStationCount * COMPLETE_REFRESH_MIN_RATIO
  );
}

export function fuelsMissingFromRefresh(
  reportedFuels: Iterable<string>,
  existingFuels: Iterable<string>,
): string[] {
  const reported = new Set(reportedFuels);
  return [...existingFuels].filter((fuel) => !reported.has(fuel));
}

export function buildStationFuelReports(
  snapshot: FeedSnapshot,
): StationReportedFuels[] {
  const reported = new Map<string, Set<string>>();
  for (const price of snapshot.prices) {
    const fuels = reported.get(price.stationCode) ?? new Set<string>();
    fuels.add(price.fuelType);
    reported.set(price.stationCode, fuels);
  }

  return snapshot.stations
    .map((station) => station.code)
    .filter((code) => (reported.get(code)?.size ?? 0) > 0)
    .map((stationCode) => ({
      stationCode,
      fuels: [...(reported.get(stationCode) ?? [])],
    }));
}