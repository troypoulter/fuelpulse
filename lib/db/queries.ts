import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "./index";
import {
  currentPrices,
  prices,
  stations,
  tomorrowPrices,
  type Price,
  type Station,
  type StationWithPricesAndDistance,
} from "./schema";
import { isActiveWaTomorrowDate } from "../tomorrow";
import { haversineDistance } from "../utils";
import {
  chunkArray,
  MAX_CANDIDATE_STATIONS,
  PRICE_QUERY_CHUNK_SIZE,
} from "../chunk";
import { filterLiveFuelPrices } from "../price-freshness";

const KM_PER_DEGREE_LAT = 111.32;

export { chunkArray, MAX_CANDIDATE_STATIONS, PRICE_QUERY_CHUNK_SIZE };

export type SearchFilters = {
  lat: number;
  lng: number;
  radiusKm: number;
  fuelType: string;
  sortBy: string;
};

function currentPriceAsPrice(row: {
  stationCode: string;
  fuelType: string;
  price: number;
  state: string | null;
  lastUpdatedRaw: string | null;
  lastUpdatedUTC: string;
  updatedAt: string | null;
}): Price {
  return {
    id: 0,
    stationCode: row.stationCode,
    fuelType: row.fuelType,
    price: row.price,
    state: row.state,
    lastUpdatedRaw: row.lastUpdatedRaw ?? "",
    lastUpdatedUTC: row.lastUpdatedUTC,
    createdAt: row.updatedAt,
  };
}

export async function getStationCount(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(stations)
    .where(eq(stations.isActive, true));
  return Number(row?.count ?? 0);
}

export type SitemapStationRow = { id: number; createdAt: string | null };

export async function listActiveStationsForSitemap(): Promise<SitemapStationRow[]> {
  return db
    .select({
      id: stations.id,
      createdAt: stations.createdAt,
    })
    .from(stations)
    .where(eq(stations.isActive, true));
}

export async function getStationById(id: number): Promise<Station | undefined> {
  const [station] = await db
    .select()
    .from(stations)
    .where(sql`${stations.id} = ${id}`)
    .limit(1);
  return station;
}

async function getLatestPricesForStationChunk(
  stationCodes: string[],
): Promise<Price[]> {
  const current = await db
    .select()
    .from(currentPrices)
    .where(inArray(currentPrices.stationCode, stationCodes));

  if (current.length > 0) {
    return current.map(currentPriceAsPrice);
  }

  const latest = db
    .select({
      stationCode: prices.stationCode,
      fuelType: prices.fuelType,
      maxUpdated: sql<string>`max(${prices.lastUpdatedUTC})`.as("maxUpdated"),
    })
    .from(prices)
    .where(inArray(prices.stationCode, stationCodes))
    .groupBy(prices.stationCode, prices.fuelType)
    .as("latest");

  return db
    .select({
      id: prices.id,
      stationCode: prices.stationCode,
      fuelType: prices.fuelType,
      price: prices.price,
      state: prices.state,
      lastUpdatedRaw: prices.lastUpdatedRaw,
      lastUpdatedUTC: prices.lastUpdatedUTC,
      createdAt: prices.createdAt,
    })
    .from(prices)
    .innerJoin(
      latest,
      and(
        sql`${prices.stationCode} = ${latest.stationCode}`,
        sql`${prices.fuelType} = ${latest.fuelType}`,
        sql`${prices.lastUpdatedUTC} = ${latest.maxUpdated}`,
      ),
    );
}

export async function getLatestPricesForStations(
  stationCodes: string[],
): Promise<Price[]> {
  if (stationCodes.length === 0) {
    return [];
  }

  const uniqueCodes = [...new Set(stationCodes)];
  const chunks = chunkArray(uniqueCodes, PRICE_QUERY_CHUNK_SIZE);
  const results: Price[] = [];

  for (const chunk of chunks) {
    const rows = await getLatestPricesForStationChunk(chunk);
    results.push(...rows);
  }

  return filterLiveFuelPrices(results);
}

export async function getStationWithLatestPrices(id: number): Promise<
  | (Station & {
      prices: Price[];
      tomorrow?: Record<string, number>;
    })
  | undefined
> {
  const station = await getStationById(id);
  if (!station) {
    return undefined;
  }

  const latestPrices = await getLatestPricesForStations([station.code]);
  if (station.state !== "WA") {
    return { ...station, prices: latestPrices };
  }

  const tomorrowRows = await db
    .select()
    .from(tomorrowPrices)
    .where(eq(tomorrowPrices.stationCode, station.code));
  const tomorrow: Record<string, number> = {};
  for (const row of tomorrowRows) {
    if (!isActiveWaTomorrowDate(row.effectiveDate)) continue;
    tomorrow[row.fuelType] = row.price;
  }

  return {
    ...station,
    prices: latestPrices,
    ...(Object.keys(tomorrow).length > 0 ? { tomorrow } : {}),
  };
}

function boundingBox(lat: number, lng: number, radiusKm: number) {
  const latDelta = radiusKm / KM_PER_DEGREE_LAT;
  const lngDenom = Math.max(
    Math.cos((lat * Math.PI) / 180) * KM_PER_DEGREE_LAT,
    0.01,
  );
  const lngDelta = radiusKm / lngDenom;

  return {
    minLat: lat - latDelta,
    maxLat: lat + latDelta,
    minLng: lng - lngDelta,
    maxLng: lng + lngDelta,
  };
}

export async function searchNearbyStations(
  filters: SearchFilters,
): Promise<StationWithPricesAndDistance[]> {
  const box = boundingBox(filters.lat, filters.lng, filters.radiusKm);

  const candidates = await db
    .select()
    .from(stations)
    .where(
      and(
        eq(stations.isActive, true),
        gte(stations.latitude, box.minLat),
        lte(stations.latitude, box.maxLat),
        gte(stations.longitude, box.minLng),
        lte(stations.longitude, box.maxLng),
      ),
    );

  const nearby = candidates
    .map((station) => ({
      ...station,
      distance: haversineDistance(
        filters.lat,
        filters.lng,
        station.latitude,
        station.longitude,
      ),
    }))
    .filter((station) => station.distance <= filters.radiusKm)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_CANDIDATE_STATIONS);

  if (nearby.length === 0) {
    return [];
  }

  const latestPrices = await getLatestPricesForStations(
    nearby.map((station) => station.code),
  );
  const pricesByStation = new Map<string, Price[]>();
  for (const price of latestPrices) {
    const list = pricesByStation.get(price.stationCode) ?? [];
    list.push(price);
    pricesByStation.set(price.stationCode, list);
  }

  return nearby
    .map((station) => ({
      ...station,
      prices: pricesByStation.get(station.code) ?? [],
    }))
    .filter((station) =>
      station.prices.some((price) => price.fuelType === filters.fuelType),
    )
    .sort((a, b) => {
      if (filters.sortBy === "distance") {
        return a.distance - b.distance;
      }
      const priceA =
        a.prices.find((price) => price.fuelType === filters.fuelType)?.price ??
        Infinity;
      const priceB =
        b.prices.find((price) => price.fuelType === filters.fuelType)?.price ??
        Infinity;
      return priceA - priceB;
    })
    .slice(0, 20);
}
