import { createFileRoute } from "@tanstack/react-router";
import { snapshotResponse } from "@/lib/snapshot";
import { parseSnapshotState, snapshotBadRequestResponse } from "@/lib/snapshot";
import { listHistoryRegionKeys, TrendsBadRequestError } from "@/lib/history";
import { historyRegionOptions } from "@/lib/regions";
import { getPriceTrends, trendsBadRequestResponse, trendsUnavailableResponse } from "@/lib/trends";
import { getFallbackDb } from "@/lib/fallback-db";
import { captureException } from "@/lib/sentry";
import { getServerSentryDsn } from "@/lib/sentry/config";

const FUEL_TYPES = new Set(["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"]);

function asNumber(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function reportTrendsFailure(error: unknown): Promise<void> {
  if (getServerSentryDsn()) {
    await captureException(error);
    return;
  }
  console.error("Price trends request failed", error);
}

export const Route = createFileRoute("/api/trends")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const stateParam = url.searchParams.get("state");
          const state = parseSnapshotState(stateParam);
          if (stateParam && !state) {
            return snapshotBadRequestResponse(`Unknown state: ${stateParam}`);
          }
          const fuelTypeRaw = (url.searchParams.get("fuelType") ?? "U91").toUpperCase();
          const fuelType = FUEL_TYPES.has(fuelTypeRaw) ? fuelTypeRaw : "U91";
          if (url.searchParams.get("regions") === "1") {
            let keys: string[];
            try {
              keys = await listHistoryRegionKeys(fuelType);
            } catch (error) {
              const fallbackDb = await getFallbackDb();
              if (!fallbackDb) throw error;
              keys = await listHistoryRegionKeys(fuelType, fallbackDb);
            }
            const regions = historyRegionOptions(keys).map((region) => ({
              key: region.key,
              label: region.label,
              state: region.state,
            }));
            return Response.json({ fuelType, regions });
          }
          const days = url.searchParams.get("days") === "30" ? 30 : 90;
          const { payload, etag } = await getPriceTrends({
            state,
            fuelType,
            days,
            region: url.searchParams.get("region"),
            lat: asNumber(url.searchParams.get("lat")),
            lng: asNumber(url.searchParams.get("lng")),
          });
          return snapshotResponse(payload, etag, request.headers.get("if-none-match"), {
            empty: payload.source === "empty",
          });
        } catch (error) {
          if (error instanceof TrendsBadRequestError) {
            return trendsBadRequestResponse(error.message);
          }
          await reportTrendsFailure(error);
          return trendsUnavailableResponse();
        }
      },
    },
  },
});
