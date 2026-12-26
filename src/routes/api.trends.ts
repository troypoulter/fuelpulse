import { createFileRoute } from "@tanstack/react-router";
import { snapshotResponse } from "@/lib/snapshot";
import { parseSnapshotState } from "@/lib/snapshot";
import { getPriceTrends } from "@/lib/trends";

const FUEL_TYPES = new Set(["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"]);

export const Route = createFileRoute("/api/trends")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const state = parseSnapshotState(url.searchParams.get("state")) ?? "NSW";
        const fuelTypeRaw = (url.searchParams.get("fuelType") ?? "E10").toUpperCase();
        const fuelType = FUEL_TYPES.has(fuelTypeRaw) ? fuelTypeRaw : "E10";
        const days = url.searchParams.get("days") === "90" ? 90 : 30;
        const { payload, etag } = await getPriceTrends({ state, fuelType, days });
        return snapshotResponse(
          payload,
          etag,
          request.headers.get("if-none-match"),
        );
      },
    },
  },
});
