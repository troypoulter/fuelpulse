import type { ReconcileStep } from "./reconcile";
import type { IngestProvider } from "./providers";
import type { AuState } from "../states";

export const RECONCILE_PERSIST_CHUNK_SIZE = 200;
export const RECONCILE_PRUNE_REPORT_CHUNK_SIZE = 300;

export type ReconcileStationsWorkflowParams = {
  provider: IngestProvider;
  step: ReconcileStep;
  state: AuState | null;
  skipSnapshots: boolean;
};

export type ReconcileAdapterResult = {
  source: string;
  skipped?: boolean;
  reason?: string;
  stations?: number;
  prune?: {
    skipped: boolean;
    pruned: number;
    fetched?: number;
    existing?: number;
  };
  deactivated?: number;
  fetched?: number;
  error?: string;
};

export type ReconcileStationsWorkflowResult = {
  success: boolean;
  provider: IngestProvider;
  step: ReconcileStep;
  state: AuState | null;
  skipSnapshots: boolean;
  results: ReconcileAdapterResult[];
  rebuilt: Array<{
    state: string;
    stationCount: number;
    etag: string;
    updatedAt: string;
  }>;
  history: { mode: string; rows: number } | null;
  errors: Array<{ step: string; source?: string; error: string }>;
};

export type ReconcileWorkflowRunStatusResponse = {
  runId: string;
  status: string;
  output?: ReconcileStationsWorkflowResult;
  error?: string;
};
