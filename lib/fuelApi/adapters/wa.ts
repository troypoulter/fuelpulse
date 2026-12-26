import { createHash } from "node:crypto";
import { namespacedStationCode, normalizeWaProductId } from "../normalize";
import { waDateToUtc } from "../time";
import type { FeedPrice, FeedSnapshot, FeedStation, FuelAdapter } from "../types";
import { parseProviderHours } from "../../hours";
import { isWaTomorrowWindow } from "../../tomorrow";
import { readXmlTag, splitXmlItems } from "../xml";
import { mapPool } from "../../async-pool";

const WA_FETCH_CONCURRENCY = 8;

const FUELWATCH_RSS = "https://www.fuelwatch.wa.gov.au/fuelwatch/fuelWatchRSS";
const PRODUCTS = [1, 2, 4, 5, 6, 7, 10, 11];
const STATE_REGIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 98];

function waExternalId(name: string, lat: number, lng: number): string {
  return createHash("sha1")
    .update(`${name}|${lat.toFixed(5)}|${lng.toFixed(5)}`)
    .digest("hex")
    .slice(0, 12);
}

async function fetchRss(
  product: number,
  stateRegion: number,
  day: "today" | "tomorrow",
): Promise<string> {
  const url = `${FUELWATCH_RSS}?Product=${product}&StateRegion=${stateRegion}&Day=${day}`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml",
      "User-Agent": "FuelPulse/1.0 (+https://fuelpulse.troypoulter.com)",
    },
  });
  if (!response.ok) {
    throw new Error(`WA FuelWatch HTTP ${response.status} for ${url}`);
  }
  return response.text();
}

async function collectWaDay(
  day: "today" | "tomorrow",
  stations: Map<string, FeedStation>,
  prices: FeedPrice[],
) {
  const jobs = PRODUCTS.flatMap((product) => {
    const fuelType = normalizeWaProductId(product);
    if (!fuelType) return [];
    return STATE_REGIONS.map((region) => ({ product, region, fuelType }));
  });

  const pages = await mapPool(jobs, WA_FETCH_CONCURRENCY, async (job) => ({
    fuelType: job.fuelType,
    xml: await fetchRss(job.product, job.region, day),
  }));

  for (const page of pages) {
    for (const item of splitXmlItems(page.xml)) {
      const name = readXmlTag(item, "trading-name") || readXmlTag(item, "title");
      const lat = Number.parseFloat(readXmlTag(item, "latitude"));
      const lng = Number.parseFloat(readXmlTag(item, "longitude"));
      const price = Number.parseFloat(readXmlTag(item, "price"));
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(price)) {
        continue;
      }
      if (price <= 0) continue;

      const externalId = waExternalId(name, lat, lng);
      const code = namespacedStationCode("WA", externalId);
      if (!stations.has(code)) {
        const suburb = readXmlTag(item, "location");
        const street = readXmlTag(item, "address");
        const hours = parseProviderHours({
          site_features:
            readXmlTag(item, "site_features") ||
            readXmlTag(item, "site-features") ||
            readXmlTag(item, "description"),
        });
        stations.set(code, {
          code,
          externalId,
          name,
          brand: readXmlTag(item, "brand") || "Independent",
          address: [street, suburb, "WA"].filter(Boolean).join(", "),
          state: "WA",
          latitude: lat,
          longitude: lng,
          source: "wa_fuelwatch",
          priceDelayHours: 0,
          openingHours: hours.openingHours,
          is24Hours: hours.is24Hours,
        });
      }

      const date = readXmlTag(item, "date") || new Date().toISOString().slice(0, 10);
      prices.push({
        stationCode: code,
        fuelType: page.fuelType,
        price,
        state: "WA",
        lastUpdatedRaw: date,
        lastUpdatedUTC: waDateToUtc(date),
      });
    }
  }
}

export const waAdapter: FuelAdapter = {
  id: "wa_fuelwatch",
  enabled: () => true,
  async fetchAll(): Promise<FeedSnapshot> {
    const stations = new Map<string, FeedStation>();
    const prices: FeedPrice[] = [];
    const tomorrowPrices: FeedPrice[] = [];

    await collectWaDay("today", stations, prices);
    if (isWaTomorrowWindow()) {
      try {
        await collectWaDay("tomorrow", stations, tomorrowPrices);
      } catch (error) {
        console.error("WA FuelWatch tomorrow prices unavailable", error);
      }
    }

    return {
      source: "wa_fuelwatch",
      stations: [...stations.values()],
      prices,
      tomorrowPrices,
    };
  },
};
