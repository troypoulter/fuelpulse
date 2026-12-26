import type { CanonicalFuelType } from "./normalize";

export type FeedStation = {
  code: string;
  externalId: string;
  name: string;
  brand: string;
  address: string;
  state: string;
  latitude: number;
  longitude: number;
  source: string;
  priceDelayHours: number;
  openingHours?: string | null;
  is24Hours?: boolean | null;
};

export type FeedPrice = {
  stationCode: string;
  fuelType: CanonicalFuelType;
  price: number;
  state: string;
  lastUpdatedRaw: string;
  lastUpdatedUTC: string;
};

export type FeedSnapshot = {
  source: string;
  stations: FeedStation[];
  prices: FeedPrice[];
  tomorrowPrices?: FeedPrice[];
};

export type FuelAdapter = {
  id: string;
  enabled: () => boolean;
  fetchAll: () => Promise<FeedSnapshot | null>;
  fetchIncremental?: () => Promise<FeedSnapshot | null>;
};
