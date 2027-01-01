import { createFileRoute } from "@tanstack/react-router";
import { ingestFuelPrices } from "@/lib/fuelApi/ingest";
import {
  pipelinePrimaryStepFailed,
  resolvePipelineHttpStatus,
} from "@/lib/fuelApi/pipeline-http-status";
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
        const params = new URL(request.url).searchParams;
        const forceFull = params.get("full") === "1";
        const incremental =
          !forceFull &&
          (params.get("incremental") === "1" || provider === "nsw_tas");
        const result = await ingestFuelPrices({ provider, incremental, forceFull });
        const partialSuccess =
          result.success === false &&
          result.results.length > 0 &&
          !pipelinePrimaryStepFailed(result);
        return Response.json(
          { ...result, partialSuccess },
          { status: resolvePipelineHttpStatus(result) },
        );
      },
    },
  },
});
