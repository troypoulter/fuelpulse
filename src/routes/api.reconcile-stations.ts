import { createFileRoute } from "@tanstack/react-router";
import { start } from "workflow/api";
import { env } from "@/lib/env";
import { bearerToken, timingSafeEqualString } from "@/lib/auth";
import { parseReconcileStep, parseSkipSnapshots } from "@/lib/fuelApi/reconcile";
import { parseIngestProvider } from "@/lib/fuelApi/providers";
import { readProviderParam } from "@/lib/ingest-auth";
import { isAuState } from "@/lib/states";
import { buildReconcileWorkflowParams } from "@/lib/fuelApi/reconcile-api";
import { resolvePipelineHttpStatus } from "@/lib/fuelApi/pipeline-http-status";
import { readReconcileWorkflowRunStatus } from "@/lib/fuelApi/reconcile-run-status";
import {
  assertValidReconcileWorkflowParams,
  reconcileStationsWorkflow,
} from "@/src/workflows/reconcile-stations";

function unauthorized() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

function reconcileAuth(request: Request): Response | null {
  const expected = env.RECONCILE_API_TOKEN;
  if (!expected) {
    return Response.json({ error: "RECONCILE_API_TOKEN is not configured" }, { status: 503 });
  }

  const provided = bearerToken(request);
  if (!provided || !timingSafeEqualString(provided, expected)) {
    return unauthorized();
  }

  return null;
}

function parseReconcileRequest(request: Request, body: string) {
  const url = new URL(request.url);
  const provider = parseIngestProvider(readProviderParam(request, body)) ?? "all";
  const step = parseReconcileStep(url.searchParams.get("step"));
  const stateRaw = url.searchParams.get("state")?.trim().toUpperCase() ?? "";
  const state = isAuState(stateRaw) ? stateRaw : null;
  const skipSnapshots = parseSkipSnapshots(url.searchParams.get("skipSnapshots"));
  return buildReconcileWorkflowParams({
    provider,
    step,
    state,
    skipSnapshots,
  });
}

export const Route = createFileRoute("/api/reconcile-stations")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authError = reconcileAuth(request);
        if (authError) return authError;

        const runId = new URL(request.url).searchParams.get("runId")?.trim();
        if (!runId) {
          return Response.json({ error: "runId query parameter is required" }, { status: 400 });
        }

        const result = await readReconcileWorkflowRunStatus(runId);
        if (result.status === "not_found") {
          return Response.json(result, { status: 404 });
        }
        if (result.status === "completed" && result.output) {
          return Response.json(result, { status: resolvePipelineHttpStatus(result.output) });
        }
        if (result.status === "failed" || result.status === "cancelled") {
          return Response.json(result, { status: 502 });
        }
        return Response.json(result);
      },
      POST: async ({ request }) => {
        const authError = reconcileAuth(request);
        if (authError) return authError;

        const body = await request.text();
        const params = parseReconcileRequest(request, body);
        assertValidReconcileWorkflowParams(params);

        const run = await start(reconcileStationsWorkflow, [params]);
        return Response.json(
          {
            ok: true,
            runId: run.runId,
            provider: params.provider,
            step: params.step,
          },
          { status: 202 },
        );
      },
    },
  },
});
