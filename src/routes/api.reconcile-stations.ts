import { createFileRoute } from "@tanstack/react-router";
import { env } from "@/lib/env";
import { bearerToken, timingSafeEqualString } from "@/lib/auth";
import { reconcileStations } from "@/lib/fuelApi/reconcile";
import { parseIngestProvider } from "@/lib/fuelApi/providers";
import { readProviderParam } from "@/lib/ingest-auth";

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
        const provider =
          parseIngestProvider(readProviderParam(request, body)) ?? "all";
        const result = await reconcileStations(provider);
        return Response.json(result);
      },
    },
  },
});
