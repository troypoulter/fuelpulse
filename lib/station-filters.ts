import { resolveBrandId, type BrandId } from "./brands";
import { stationHoursStatus } from "./hours";

export type StationFilterState = {
  brands: BrandId[];
  openNow: boolean;
  only24h: boolean;
};

export const DEFAULT_STATION_FILTERS: StationFilterState = {
  brands: [],
  openNow: false,
  only24h: false,
};

export const MAJOR_FILTER_BRANDS: Array<{ id: BrandId; label: string }> = [
  { id: "ampol", label: "Ampol" },
  { id: "eg-ampol", label: "EG Ampol" },
  { id: "bp", label: "BP" },
  { id: "shell", label: "Shell" },
  { id: "otr", label: "OTR" },
  { id: "coles", label: "Coles Express" },
  { id: "seven-eleven", label: "7-Eleven" },
  { id: "united", label: "United" },
  { id: "metro", label: "Metro" },
  { id: "costco", label: "Costco" },
  { id: "liberty", label: "Liberty" },
  { id: "puma", label: "Puma" },
  { id: "independent", label: "Independent" },
];

export function stationMatchesFilters(
  station: {
    brand: string;
    name: string;
    openingHours?: string | null;
    is24Hours?: number | boolean | null;
    state?: string | null;
  },
  filters: StationFilterState,
  now = new Date(),
): boolean {
  if (filters.brands.length > 0) {
    const id = resolveBrandId(station.brand, station.name);
    if (!filters.brands.includes(id)) return false;
  }

  const alwaysOpen = station.is24Hours === true || station.is24Hours === 1;
  if (filters.only24h && !alwaysOpen) return false;

  if (filters.openNow) {
    const status = stationHoursStatus({
      openingHours: station.openingHours,
      is24Hours: station.is24Hours,
      state: station.state,
      now,
    });
    if (status && !status.open) return false;
  }

  return true;
}

export function filtersActive(filters: StationFilterState): boolean {
  return filters.brands.length > 0 || filters.openNow || filters.only24h;
}
