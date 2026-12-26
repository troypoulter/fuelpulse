import { env } from "../../env";
import {
  informedSourcesPriceToCents,
  namespacedStationCode,
  normalizeFuelType,
} from "../normalize";
import { isoToUtc } from "../time";
import { parseProviderHours } from "../../hours";
import type { FeedSnapshot, FuelAdapter } from "../types";

type InformedSourcesRegion = {
  state: "QLD" | "SA" | "NT";
  host: string;
  geoRegionId: number;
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
    host: "https://fppdirectapi-prodau-app.azurewebsites.net",
    geoRegionId: 7,
  },
];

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

async function resolveNtGeoRegionId(host: string, token: string): Promise<number> {
  try {
    const payload = await fpdapiGet<{
      GeographicRegions?: Array<{
        GeoRegionLevel?: number;
        GeoRegionId?: number;
        Name?: string;
        Abbrev?: string;
      }>;
    }>(host, "/Subscriber/GetCountryGeographicRegions?countryId=21", token);
    const match = (payload.GeographicRegions ?? []).find((region) => {
      const name = `${region.Name ?? ""} ${region.Abbrev ?? ""}`.toUpperCase();
      return (
        region.GeoRegionLevel === 3 &&
        (name.includes("NORTHERN") || name.includes("NT"))
      );
    });
    return match?.GeoRegionId ?? 7;
  } catch {
    return 7;
  }
}

async function fetchRegion(
  region: InformedSourcesRegion,
  token: string,
): Promise<FeedSnapshot> {
  const geoRegionId =
    region.state === "NT"
      ? await resolveNtGeoRegionId(region.host, token)
      : region.geoRegionId;

  const [sitesPayload, pricesPayload, fuelsPayload, brandsPayload] =
    await Promise.all([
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

  const fuelNames = new Map(
    (fuelsPayload.Fuels ?? []).map((fuel) => [fuel.FuelId, fuel.Name ?? ""]),
  );
  const brandNames = new Map(
    (brandsPayload.Brands ?? []).map((brand) => [brand.BrandId, brand.Name ?? ""]),
  );

  const stations = (sitesPayload.S ?? []).flatMap((site) => {
    const externalId = String(site.S ?? "");
    const lat = Number(site.Lat);
    const lng = Number(site.Lng);
    if (!externalId || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return [];
    }
    const hours = parseProviderHours(site);
    return [
      {
        code: namespacedStationCode(region.state, externalId),
        externalId,
        name: String(site.N ?? `${region.state} station`),
        brand: brandNames.get(Number(site.B)) || "Independent",
        address: [site.A, site.P, region.state].filter(Boolean).join(", "),
        state: region.state,
        latitude: lat,
        longitude: lng,
        source: "informed_sources",
        priceDelayHours: 0,
        openingHours: hours.openingHours,
        is24Hours: hours.is24Hours,
      },
    ];
  });

  const prices = (pricesPayload.SitePrices ?? []).flatMap((row) => {
    const fuelId = Number(row.FuelId);
    const fuelType =
      normalizeFuelType(fuelId, region.state.toLowerCase() as "qld" | "sa" | "nt") ??
      normalizeFuelType(fuelNames.get(fuelId) ?? "");
    const cents = informedSourcesPriceToCents(Number(row.Price));
    const externalId = String(row.SiteId ?? "");
    if (!fuelType || cents === null || !externalId) {
      return [];
    }
    const raw = String(row.TransactionDateUtc ?? new Date().toISOString());
    return [
      {
        stationCode: namespacedStationCode(region.state, externalId),
        fuelType,
        price: cents,
        state: region.state,
        lastUpdatedRaw: raw,
        lastUpdatedUTC: isoToUtc(raw),
      },
    ];
  });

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
    for (const region of REGIONS) {
      snapshots.push(await fetchRegion(region, token));
    }

    return {
      source: "informed_sources",
      stations: snapshots.flatMap((snapshot) => snapshot.stations),
      prices: snapshots.flatMap((snapshot) => snapshot.prices),
    };
  },
};
