type PipelineResult = {
  success: boolean;
  results: Array<{ skipped?: boolean; error?: string }>;
  errors: Array<{ step: string }>;
};

const PRIMARY_FAILURE_STEPS = new Set(["ingest", "reconcile"]);

export function pipelinePrimaryStepFailed(result: PipelineResult): boolean {
  if (result.results.some((entry) => entry.skipped === false && entry.error)) {
    return true;
  }
  return result.errors.some((entry) => PRIMARY_FAILURE_STEPS.has(entry.step));
}

/** HTTP status for ingest/reconcile pipeline responses (GitHub Actions curl --fail). */
export function resolvePipelineHttpStatus(result: PipelineResult): number {
  if (result.success) return 200;
  if (pipelinePrimaryStepFailed(result)) return 502;
  return 200;
}
