import { resolveBrandId } from "./brands";
import { median } from "./search-local";
import type { SnapshotStation, StateSnapshot } from "./snapshot";

export type SpotlightStation = {
  id: number;
  name: string;
  brand: string;
  address: string;
  suburb: string;
  price: number;
  lat: number;
  lng: number;
};

export type SuburbSpread = {
  suburb: string;
  cheapest: number;
  dearest: number;
  spread: number;
  stationCount: number;
};

export type SpotlightPayload = {
  state: string;
  fuelType: string;
  cheapest: SpotlightStation[];
  cheapestSevenEleven: SpotlightStation | null;
  suburbs: SuburbSpread[];
};

export function suburbFromAddress(address: string): string {
  const withoutState = address
    .replace(/\b(NSW|ACT|VIC|QLD|SA|WA|TAS|NT)\b.*$/i, "")
    .replace(/\b\d{4}\b/g, "")
    .trim();
  const parts = withoutState
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) return parts[parts.length - 1] ?? withoutState;
  const tokens = withoutState.split(/\s+/);
  return tokens.slice(-2).join(" ") || address;
}

function toSpotlightStation(station: SnapshotStation, fuelType: string): SpotlightStation | null {
  const price = station.prices[fuelType];
  if (price === undefined) return null;
  return {
    id: station.id,
    name: station.name,
    brand: station.brand,
    address: station.address,
    suburb: suburbFromAddress(station.address),
    price,
    lat: station.lat,
    lng: station.lng,
  };
}

export function buildSpotlight(snapshot: StateSnapshot, fuelType: string): SpotlightPayload {
  const priced = snapshot.stations
    .map((station) => toSpotlightStation(station, fuelType))
    .filter((station): station is SpotlightStation => station !== null)
    .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));

  const cheapestSevenEleven =
    priced.find((station) => resolveBrandId(station.brand, station.name) === "seven-eleven") ??
    null;

  const bySuburb = new Map<string, number[]>();
  for (const station of priced) {
    const list = bySuburb.get(station.suburb) ?? [];
    list.push(station.price);
    bySuburb.set(station.suburb, list);
  }

  const suburbs = [...bySuburb.entries()]
    .map(([suburb, prices]) => {
      const cheapest = Math.min(...prices);
      const dearest = Math.max(...prices);
      return {
        suburb,
        cheapest,
        dearest,
        spread: Math.round((dearest - cheapest) * 10) / 10,
        stationCount: prices.length,
      };
    })
    .sort((a, b) => a.cheapest - b.cheapest || a.suburb.localeCompare(b.suburb))
    .slice(0, 8);

  return {
    state: snapshot.state,
    fuelType,
    cheapest: priced.slice(0, 5),
    cheapestSevenEleven,
    suburbs,
  };
}

export function statewideMedian(snapshot: StateSnapshot, fuelType: string): number {
  const prices = snapshot.stations
    .map((station) => station.prices[fuelType])
    .filter((price): price is number => price !== undefined);
  return median(prices);
}
