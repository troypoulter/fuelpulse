import {
  informedSourcesPriceToCents,
  namespacedStationCode,
  normalizeFuelType,
} from "../normalize";
import { isoToUtc } from "../time";
import { parseProviderHours } from "../../hours";
import type { FeedPrice, FeedStation } from "../types";

export type InformedSourcesState = "QLD" | "SA" | "NT" | "TAS";

export type InformedSourcesSiteRow = Record<string, unknown>;
export type InformedSourcesPriceRow = Record<string, unknown>;

export function parseInformedSourcesSites(
  sites: InformedSourcesSiteRow[],
  state: InformedSourcesState,
  brandNames: Map<number, string>,
): FeedStation[] {
  return sites.flatMap((site) => {
    const externalId = String(site.S ?? "");
    const lat = Number(site.Lat);
    const lng = Number(site.Lng);
    if (!externalId || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return [];
    }
    const hours = parseProviderHours(site);
    return [
      {
        code: namespacedStationCode(state, externalId),
        externalId,
        name: String(site.N ?? `${state} station`),
        brand: brandNames.get(Number(site.B)) || "Independent",
        address: [site.A, site.P, state].filter(Boolean).join(", "),
        state,
        latitude: lat,
        longitude: lng,
        source: "informed_sources",
        priceDelayHours: 0,
        openingHours: hours.openingHours,
        is24Hours: hours.is24Hours,
      },
    ];
  });
}

export function parseInformedSourcesPrices(
  rows: InformedSourcesPriceRow[],
  state: InformedSourcesState,
  fuelNames: Map<number, string>,
): FeedPrice[] {
  const fuelSource = state.toLowerCase() as "qld" | "sa" | "nt" | "tas";
  return rows.flatMap((row) => {
    const fuelId = Number(row.FuelId);
    const fuelType =
      normalizeFuelType(fuelId, fuelSource) ?? normalizeFuelType(fuelNames.get(fuelId) ?? "");
    const cents = informedSourcesPriceToCents(Number(row.Price));
    const externalId = String(row.SiteId ?? "");
    if (!fuelType || cents === null || !externalId) {
      return [];
    }
    const raw = String(row.TransactionDateUtc ?? new Date().toISOString());
    return [
      {
        stationCode: namespacedStationCode(state, externalId),
        fuelType,
        price: cents,
        state,
        lastUpdatedRaw: raw,
        lastUpdatedUTC: isoToUtc(raw),
      },
    ];
  });
}
