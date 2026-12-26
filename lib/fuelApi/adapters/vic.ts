import { v4 as uuidv4 } from "uuid";
import { env } from "../../env";
import { centsPrice, namespacedStationCode, normalizeFuelType } from "../normalize";
import { isoToUtc } from "../time";
import { parseProviderHours } from "../../hours";
import type { FeedSnapshot, FuelAdapter } from "../types";

const VIC_PRICES_URL =
  "https://api.fuel.service.vic.gov.au/open-data/v1/fuel/prices";

type VicPrice = {
  fuelType?: string;
  price?: number;
  isAvailable?: boolean;
  updatedAt?: string;
};

type VicStation = {
  fuelStation?: {
    id?: string;
    name?: string;
    brandId?: string;
    address?: string;
    location?: { latitude?: number; longitude?: number };
    openingHours?: unknown;
    tradingHours?: unknown;
    is24Hours?: unknown;
    isOpen24Hours?: unknown;
    workingHours?: unknown;
  };
  fuelPrices?: VicPrice[];
  updatedAt?: string;
  openingHours?: unknown;
  tradingHours?: unknown;
};

export const vicAdapter: FuelAdapter = {
  id: "vic_servo_saver",
  enabled: () => Boolean(env.SERVICE_VIC_CONSUMER_ID),
  async fetchAll(): Promise<FeedSnapshot | null> {
    const consumerId = env.SERVICE_VIC_CONSUMER_ID;
    if (!consumerId) {
      return null;
    }

    const response = await fetch(VIC_PRICES_URL, {
      headers: {
        Accept: "application/json",
        "User-Agent": "FuelPulse/1.0",
        "x-consumer-id": consumerId,
        "x-transactionid": uuidv4(),
      },
    });
    if (!response.ok) {
      throw new Error(`VIC Servo Saver HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      fuelPriceDetails?: VicStation[];
    };

    const stations = [];
    const prices = [];

    for (const row of payload.fuelPriceDetails ?? []) {
      const station = row.fuelStation;
      const externalId = station?.id;
      const lat = station?.location?.latitude;
      const lng = station?.location?.longitude;
      if (!externalId || lat === undefined || lng === undefined) {
        continue;
      }

      const code = namespacedStationCode("VIC", externalId);
      const hours = parseProviderHours({
        ...(station as Record<string, unknown>),
        ...(row as Record<string, unknown>),
      });
      stations.push({
        code,
        externalId,
        name: station.name || "Victorian station",
        brand: station.brandId || "Independent",
        address: station.address || "Victoria",
        state: "VIC",
        latitude: lat,
        longitude: lng,
        source: "vic_servo_saver",
        priceDelayHours: 24,
        openingHours: hours.openingHours,
        is24Hours: hours.is24Hours,
      });

      for (const price of row.fuelPrices ?? []) {
        if (price.isAvailable === false) continue;
        const fuelType = normalizeFuelType(price.fuelType ?? "", "vic");
        const cents = centsPrice(price.price ?? NaN);
        if (!fuelType || cents === null) continue;
        const raw = price.updatedAt || row.updatedAt || new Date().toISOString();
        prices.push({
          stationCode: code,
          fuelType,
          price: cents,
          state: "VIC",
          lastUpdatedRaw: raw,
          lastUpdatedUTC: isoToUtc(raw),
        });
      }
    }

    return { source: "vic_servo_saver", stations, prices };
  },
};
