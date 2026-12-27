import { createFileRoute } from "@tanstack/react-router";
import { ingestFuelPrices } from "@/lib/fuelApi/ingest";
import { parseIngestProvider } from "@/lib/fuelApi/providers";
import { authorizeIngestRequest, readProviderParam } from "@/lib/ingest-auth";

export const Route = createFileRoute("/api/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.text();
        const denied = await authorizeIngestRequest(request, body);
        if (denied) return denied;

        const provider = parseIngestProvider(readProviderParam(request, body)) ?? "all";
        const incremental =
          new URL(request.url).searchParams.get("incremental") === "1" ||
          provider === "nsw_tas";
        const result = await ingestFuelPrices({ provider, incremental });
        return Response.json(
          {
            ...result,
            partialSuccess: result.success === false && result.results.length > 0,
          },
          { status: 200 },
        );
      },
    },
  },
});
