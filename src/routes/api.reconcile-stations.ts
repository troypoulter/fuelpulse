import { createFileRoute } from "@tanstack/react-router";
import { env } from "@/lib/env";
import { bearerToken, timingSafeEqualString } from "@/lib/auth";
import {
  parseReconcileStep,
  parseSkipSnapshots,
  reconcileStations,
} from "@/lib/fuelApi/reconcile";
import { parseIngestProvider } from "@/lib/fuelApi/providers";
import { readProviderParam } from "@/lib/ingest-auth";
import { isAuState } from "@/lib/states";

export const Route = createFileRoute("/api/reconcile-stations")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = env.RECONCILE_API_TOKEN;
        if (!expected) {
          return Response.json(
            { error: "RECONCILE_API_TOKEN is not configured" },
            { status: 503 },
          );
        }

        const provided = bearerToken(request);
        if (!provided || !timingSafeEqualString(provided, expected)) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await request.text();
        const url = new URL(request.url);
        const provider =
          parseIngestProvider(readProviderParam(request, body)) ?? "all";
        const step = parseReconcileStep(url.searchParams.get("step"));
        const stateRaw = url.searchParams.get("state")?.trim().toUpperCase() ?? "";
        const state = isAuState(stateRaw) ? stateRaw : null;
        const skipSnapshots = parseSkipSnapshots(
          url.searchParams.get("skipSnapshots"),
        );
        const result = await reconcileStations(provider, {
          step,
          state,
          skipSnapshots,
        });
        return Response.json(result, { status: result.success ? 200 : 500 });
      },
    },
  },
});
