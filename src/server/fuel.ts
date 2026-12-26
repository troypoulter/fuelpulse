import { createServerFn } from "@tanstack/react-start";
import {
  getStationCount,
  getStationWithLatestPrices,
  searchNearbyStations,
} from "@/lib/db/queries";

export const fetchStationCount = createServerFn({ method: "GET" }).handler(
  async () => getStationCount(),
);

export const fetchSearchResults = createServerFn({ method: "GET" })
  .validator(
    (data: {
      lat: number;
      lng: number;
      radiusKm: number;
      fuelType: string;
      sortBy: string;
    }) => data,
  )
  .handler(async ({ data }) => searchNearbyStations(data));

export const fetchStationDetails = createServerFn({ method: "GET" })
  .validator((data: { id: number }) => data)
  .handler(async ({ data }) => getStationWithLatestPrices(data.id));

export const fetchCommitSha = createServerFn({ method: "GET" }).handler(
  async () =>
    process.env.VERCEL_GIT_COMMIT_SHA ??
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ??
    "local",
);
