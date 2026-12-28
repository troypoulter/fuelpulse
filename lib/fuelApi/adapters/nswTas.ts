import { fuelApiClient } from "../fuelApiClient";
import { namespacedStationCode, normalizeFuelType } from "../normalize";
import { fuelCheckTimestampToUtc } from "../time";
import { parseProviderHours } from "../../hours";
import type { FeedSnapshot, FuelAdapter } from "../types";

function toSnapshot(
  payload: Awaited<ReturnType<typeof fuelApiClient.getAllCurrentPrices>>,
): FeedSnapshot {
  const stations = payload.stations.map((station) => {
    const state = station.state.toUpperCase();
    const externalId = station.code;
    const hours = parseProviderHours(station as Record<string, unknown>);
    return {
      code: namespacedStationCode(state, externalId),
      externalId,
      name: station.name,
      brand: station.brand,
      address: station.address,
      state,
      latitude: station.location.latitude,
      longitude: station.location.longitude,
      source: "nsw_fuelcheck",
      priceDelayHours: 0,
      openingHours: hours.openingHours,
      is24Hours: hours.is24Hours,
    };
  });

  const stationState = new Map(
    payload.stations.map((station) => [station.code, station.state.toUpperCase()]),
  );

  const prices = payload.prices.flatMap((price) => {
    const fuelType = normalizeFuelType(price.fueltype, "nsw");
    if (!fuelType) return [];
    const state = (
      price.state ||
      stationState.get(String(price.stationcode)) ||
      "NSW"
    ).toUpperCase();
    const externalId = String(price.stationcode);
    return [
      {
        stationCode: namespacedStationCode(state, externalId),
        fuelType,
        price: price.price,
        state,
        lastUpdatedRaw: price.lastupdated,
        lastUpdatedUTC: fuelCheckTimestampToUtc(price.lastupdated, state),
      },
    ];
  });

  return { source: "nsw_fuelcheck", stations, prices };
}

export const nswTasAdapter: FuelAdapter = {
  id: "nsw_fuelcheck",
  enabled: () => true,
  async fetchAll() {
    const oauth = await fuelApiClient.getOAuth();
    return toSnapshot(await fuelApiClient.getAllCurrentPrices(oauth.access_token));
  },
  async fetchIncremental() {
    const oauth = await fuelApiClient.getOAuth();
    return toSnapshot(await fuelApiClient.getNewPrices(oauth.access_token));
  },
};
