import { env } from "../../env";
import {
  parseInformedSourcesPrices,
  parseInformedSourcesSites,
  type InformedSourcesState,
} from "./informedSourcesParse";
import type { FeedSnapshot, FuelAdapter } from "../types";

const AU_GATEWAY_HOST = "https://fppdirectapi-prodau-app.azurewebsites.net";

type InformedSourcesRegion = {
  state: InformedSourcesState;
  host: string;
  geoRegionId?: number;
  geoRegionMatchers?: string[];
};

const REGIONS: InformedSourcesRegion[] = [
  {
    state: "QLD",
    host: "https://fppdirectapi-prod.fuelpricesqld.com.au",
    geoRegionId: 1,
  },
  {
    state: "SA",
    host: "https://fppdirectapi-prod.safuelpricinginformation.com.au",
    geoRegionId: 4,
  },
  {
    state: "NT",
    host: AU_GATEWAY_HOST,
    geoRegionMatchers: ["NORTHERN", "NT"],
    geoRegionId: 7,
  },
  {
    state: "TAS",
    host: AU_GATEWAY_HOST,
    geoRegionMatchers: ["TASMANIA", "TAS"],
    geoRegionId: 6,
  },
];

/** FPDAPI token currently returns QLD sites only; add SA, NT (and TAS if ever needed) when access lands. */
const LIVE_REGIONS = REGIONS.filter((region) => region.state === "QLD");

async function fpdapiGet<T>(host: string, path: string, token: string): Promise<T> {
  const response = await fetch(`${host}${path}`, {
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `FPDAPI SubscriberToken=${token}`,
    },
  });
  if (!response.ok) {
    throw new Error(`Informed Sources HTTP ${response.status} for ${host}${path}`);
  }
  return (await response.json()) as T;
}

async function resolveGeoRegionId(region: InformedSourcesRegion, token: string): Promise<number> {
  if (region.geoRegionId != null && !region.geoRegionMatchers?.length) {
    return region.geoRegionId;
  }

  const fallback = region.geoRegionId ?? 1;
  try {
    const payload = await fpdapiGet<{
      GeographicRegions?: Array<{
        GeoRegionLevel?: number;
        GeoRegionId?: number;
        Name?: string;
        Abbrev?: string;
      }>;
    }>(region.host, "/Subscriber/GetCountryGeographicRegions?countryId=21", token);
    const matchers = (region.geoRegionMatchers ?? []).map((value) => value.toUpperCase());
    const match = (payload.GeographicRegions ?? []).find((entry) => {
      if (entry.GeoRegionLevel !== 3) return false;
      const name = `${entry.Name ?? ""} ${entry.Abbrev ?? ""}`.toUpperCase();
      return matchers.some((needle) => name.includes(needle));
    });
    return match?.GeoRegionId ?? fallback;
  } catch {
    return fallback;
  }
}

async function fetchRegion(region: InformedSourcesRegion, token: string): Promise<FeedSnapshot> {
  const geoRegionId = await resolveGeoRegionId(region, token);

  const [sitesPayload, pricesPayload, fuelsPayload, brandsPayload] = await Promise.all([
    fpdapiGet<{ S?: Array<Record<string, unknown>> }>(
      region.host,
      `/Subscriber/GetFullSiteDetails?countryId=21&geoRegionLevel=3&geoRegionId=${geoRegionId}`,
      token,
    ),
    fpdapiGet<{ SitePrices?: Array<Record<string, unknown>> }>(
      region.host,
      `/Price/GetSitesPrices?countryId=21&geoRegionLevel=3&geoRegionId=${geoRegionId}`,
      token,
    ),
    fpdapiGet<{ Fuels?: Array<{ FuelId?: number; Name?: string }> }>(
      region.host,
      "/Subscriber/GetCountryFuelTypes?countryId=21",
      token,
    ),
    fpdapiGet<{ Brands?: Array<{ BrandId?: number; Name?: string }> }>(
      region.host,
      "/Subscriber/GetCountryBrands?countryId=21",
      token,
    ),
  ]);

  const fuelNames = new Map<number, string>();
  for (const fuel of fuelsPayload.Fuels ?? []) {
    if (fuel.FuelId == null) continue;
    fuelNames.set(fuel.FuelId, fuel.Name ?? "");
  }
  const brandNames = new Map<number, string>();
  for (const brand of brandsPayload.Brands ?? []) {
    if (brand.BrandId == null) continue;
    brandNames.set(brand.BrandId, brand.Name ?? "");
  }

  const stations = parseInformedSourcesSites(sitesPayload.S ?? [], region.state, brandNames);
  const prices = parseInformedSourcesPrices(
    pricesPayload.SitePrices ?? [],
    region.state,
    fuelNames,
  );

  return { source: "informed_sources", stations, prices };
}

export const informedSourcesAdapter: FuelAdapter = {
  id: "informed_sources",
  enabled: () => Boolean(env.FPDAPI_SUBSCRIBER_TOKEN),
  async fetchAll() {
    const token = env.FPDAPI_SUBSCRIBER_TOKEN;
    if (!token) {
      return null;
    }

    const snapshots: FeedSnapshot[] = [];
    for (const region of LIVE_REGIONS) {
      snapshots.push(await fetchRegion(region, token));
    }

    return {
      source: "informed_sources",
      stations: snapshots.flatMap((snapshot) => snapshot.stations),
      prices: snapshots.flatMap((snapshot) => snapshot.prices),
    };
  },
};
