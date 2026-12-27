import { DISCOUNT_PRESETS, type DiscountSettings } from "./discounts";
import { MAJOR_FILTER_BRANDS, type StationFilterState } from "./station-filters";

export const RADIUS_KM_OPTIONS = [5, 8, 12, 20] as const;

export function sortFilterLabel(sortBy: string): string {
  return sortBy === "distance" ? "Near" : "Cheap";
}

export function radiusFilterLabel(radiusKm: number): string {
  return `${radiusKm} km`;
}

export function brandFilterLabel(filters: StationFilterState): string {
  if (filters.brands.length === 0) return "All";
  if (filters.brands.length === 1) {
    return (
      MAJOR_FILTER_BRANDS.find((brand) => brand.id === filters.brands[0])?.label ??
      "1"
    ).split(" ")[0]!;
  }
  return `${filters.brands.length}`;
}

export function hoursFilterLabel(filters: StationFilterState): string {
  if (filters.openNow && filters.only24h) return "Open·24h";
  if (filters.openNow) return "Open";
  if (filters.only24h) return "24h";
  return "Any";
}

export function truePriceFilterLabel(discounts: DiscountSettings): string {
  if (!discounts.enabled) return "Off";
  if (discounts.presets.length === 0) return "On";
  if (discounts.presets.length === 1) {
    return (
      DISCOUNT_PRESETS.find((preset) => preset.id === discounts.presets[0])?.label ??
      "On"
    ).split(" ")[0]!;
  }
  return `${discounts.presets.length}`;
}