import { createServerFn } from "@tanstack/react-start";
import { getCachedStationCount } from "@/lib/snapshot";
import {
  getStationWithLatestPrices,
  searchNearbyStations,
} from "@/lib/db/queries";
import { toUserFacingFuelError } from "@/lib/errors";
import { captureException } from "@/lib/sentry";

async function withSafeFuelErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    await captureException(error);
    throw toUserFacingFuelError(error);
  }
}

export const fetchStationCount = createServerFn({ method: "GET" }).handler(
  async () => withSafeFuelErrors(() => getCachedStationCount()),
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
  .handler(async ({ data }) =>
    withSafeFuelErrors(() => searchNearbyStations(data)),
  );

export const fetchStationDetails = createServerFn({ method: "GET" })
  .validator((data: { id: number }) => data)
  .handler(async ({ data }) =>
    withSafeFuelErrors(() => getStationWithLatestPrices(data.id)),
  );

export const fetchCommitSha = createServerFn({ method: "GET" }).handler(
  async () =>
    process.env.VERCEL_GIT_COMMIT_SHA ??
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ??
    "local",
);
