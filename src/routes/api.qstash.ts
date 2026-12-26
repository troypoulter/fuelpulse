import { createFileRoute } from "@tanstack/react-router";
import { Receiver } from "@upstash/qstash";
import { env } from "@/lib/env";
import { fuelApiClient } from "@/lib/fuelApi/fuelApiClient";
import {
  insertPriceSchema,
  insertStationSchema,
  prices,
  stations,
} from "@/lib/db/schema";
import { db } from "@/lib/db";
import { convertToISO8601 } from "@/lib/utils";

const BATCH_SIZE = 1000;

async function ingestFuelPrices() {
  const oAuth = await fuelApiClient.getOAuth();
  const currentPrices = await fuelApiClient.getNewPrices(oAuth.access_token);

  const stationDbInsert = currentPrices.stations.map((station) =>
    insertStationSchema.parse({
      name: station.name,
      address: station.address,
      state: station.state,
      code: station.code,
      brand: station.brand,
      latitude: station.location.latitude,
      longitude: station.location.longitude,
    }),
  );

  for (let i = 0; i < stationDbInsert.length; i += BATCH_SIZE) {
    const batch = stationDbInsert.slice(i, i + BATCH_SIZE);
    await db.insert(stations).values(batch).onConflictDoNothing();
  }

  const pricesDbInsert = currentPrices.prices.map((price) =>
    insertPriceSchema.parse({
      stationCode: price.stationcode.toString(),
      fuelType: price.fueltype,
      price: price.price,
      state: price.state,
      lastUpdatedRaw: price.lastupdated,
      lastUpdatedUTC: convertToISO8601(price.lastupdated, "Australia/Sydney"),
    }),
  );

  for (let i = 0; i < pricesDbInsert.length; i += BATCH_SIZE) {
    const batch = pricesDbInsert.slice(i, i + BATCH_SIZE);
    await db.insert(prices).values(batch).onConflictDoNothing();
  }

  return { success: true };
}

async function verifyQstash(request: Request, body: string) {
  if (env.NODE_ENV !== "production") {
    return;
  }

  const receiver = new Receiver({
    currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
    nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
  });

  await receiver.verify({
    signature: request.headers.get("upstash-signature") ?? "",
    body,
  });
}

export const Route = createFileRoute("/api/qstash")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.text();
        await verifyQstash(request, body);
        const result = await ingestFuelPrices();
        return Response.json(result);
      },
    },
  },
});
