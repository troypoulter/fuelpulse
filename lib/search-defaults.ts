export const SYDNEY_SEARCH = {
  lat: -33.8688,
  long: 151.2093,
  fuelType: "U91",
  radius: 5,
  tankSize: 50,
  sortBy: "price",
  location: "Sydney NSW 2000",
} as const;

export const DEFAULT_SEARCH_FILTERS = {
  fuelType: "U91",
  radius: 5,
  tankSize: 50,
  sortBy: "price",
} as const;

export function nearbyLocationPhrase(location?: string): string {
  if (!location || location === "Near you") {
    return "you";
  }
  return location;
}

export const LAST_SEARCH_STORAGE_KEY = "fuelpulse:lastSearch";
