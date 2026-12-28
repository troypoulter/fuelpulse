import { getRun } from "workflow/api";
import type { ReconcileWorkflowRunStatusResponse } from "./reconcile-workflow";
import type { ReconcileStationsWorkflowResult } from "./reconcile-workflow";
import { errorMessage } from "../retry";

const TERMINAL_FAILURE_STATUSES = new Set(["failed", "cancelled"]);

export async function readReconcileWorkflowRunStatus(
  runId: string,
): Promise<ReconcileWorkflowRunStatusResponse> {
  const run = getRun<ReconcileStationsWorkflowResult>(runId);
  const exists = await run.exists;
  if (!exists) {
    return { runId, status: "not_found" };
  }

  const status = await run.status;
  const response: ReconcileWorkflowRunStatusResponse = { runId, status };

  if (status === "completed") {
    response.output = await run.returnValue;
    return response;
  }

  if (TERMINAL_FAILURE_STATUSES.has(status)) {
    try {
      await run.returnValue;
    } catch (error) {
      response.error = errorMessage(error);
    }
  }

  return response;
}
