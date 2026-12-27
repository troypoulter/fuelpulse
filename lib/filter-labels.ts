import { type DiscountSettings } from "./discounts";
import { MAJOR_FILTER_BRANDS, type StationFilterState } from "./station-filters";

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

export function rewardsFilterLabel(discounts: DiscountSettings): string {
  return discounts.enabled ? "On" : "Off";
}