import type { IngestProvider } from "./providers";
import type { AuState } from "../states";
import type { ReconcileStep } from "./reconcile-shared";
import type { ReconcileStationsWorkflowParams } from "./reconcile-workflow";

export function buildReconcileWorkflowParams(options: {
  provider: IngestProvider;
  step: ReconcileStep;
  state: AuState | null;
  skipSnapshots: boolean;
}): ReconcileStationsWorkflowParams {
  return {
    provider: options.provider,
    step: options.step,
    state: options.state,
    skipSnapshots: options.skipSnapshots,
  };
}
