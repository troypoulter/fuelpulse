import { median } from "./search-local";

export const MIN_REPRESENTATIVE_HISTORY_DAYS = 7;
const SPARSE_STATION_FLOOR = 3;
const REPRESENTATIVE_STATION_FLOOR = 5;
const MIN_REGION_STATIONS = 8;

export function representativeStationFloor(
  series: Array<{ stationCount?: number }>,
): number {
  const counts = series
    .map((point) => point.stationCount)
    .filter((count): count is number => typeof count === "number" && count > 0);
  if (counts.length === 0) return 0;
  const typical = median(counts);
  const peak = Math.max(...counts);
  if (typical >= REPRESENTATIVE_STATION_FLOOR || peak >= MIN_REGION_STATIONS) {
    return REPRESENTATIVE_STATION_FLOOR;
  }
  if (typical >= SPARSE_STATION_FLOOR || peak >= REPRESENTATIVE_STATION_FLOOR) {
    return SPARSE_STATION_FLOOR;
  }
  return 0;
}

export function filterRepresentativeHistory<T extends { stationCount?: number }>(
  series: T[],
): T[] {
  const floor = representativeStationFloor(series);
  if (floor <= 0) return series;
  const filtered = series.filter(
    (point) => point.stationCount == null || point.stationCount >= floor,
  );
  return filtered.length > 0 ? filtered : series;
}
