import { FatalError } from "workflow";
import {
  RECONCILE_PRUNE_REPORT_CHUNK_SIZE,
  type ReconcileAdapterResult,
  type ReconcileStationsWorkflowParams,
  type ReconcileStationsWorkflowResult,
} from "@/lib/fuelApi/reconcile-workflow";
import {
  RECONCILE_STEPS,
  SAFETY_THRESHOLDS,
  providerForState,
} from "@/lib/fuelApi/reconcile-shared";
import { PROVIDER_ADAPTER_IDS, PROVIDER_STATES } from "@/lib/fuelApi/providers";
import { chunkArray } from "@/lib/chunk";
import { errorMessage } from "@/lib/retry";
import {
  buildStationFuelReports,
  isCompleteProviderRefresh,
} from "@/lib/fuelApi/prune-reports";
import { RECONCILE_PERSIST_CHUNK_SIZE } from "@/lib/fuelApi/reconcile-workflow";
import {
  captureWorkflowErrorStep,
  countActiveStationsStep,
  deactivateMissingStationsStep,
  fetchAdapterSnapshotStep,
  persistPriceChangesChunkStep,
  persistTomorrowPricesChunkStep,
  pruneExpiredTomorrowPricesStep,
  pruneUnreportedFuelsChunkStep,
  pruneWithdrawnTomorrowPricesStep,
  rebuildHistoryStep,
  rebuildSnapshotsStep,
  upsertStationsChunkStep,
} from "./reconcile-stations.steps";

export async function reconcileStationsWorkflow(
  params: ReconcileStationsWorkflowParams,
): Promise<ReconcileStationsWorkflowResult> {
  "use workflow";

  const resolvedProvider = params.state
    ? providerForState(params.state)
    : params.provider;
  const targetStates = params.state
    ? [params.state]
    : PROVIDER_STATES[resolvedProvider];
  const results: ReconcileAdapterResult[] = [];
  const errors: ReconcileStationsWorkflowResult["errors"] = [];

  if (params.step === "all" || params.step === "reconcile") {
    const adapterIds = PROVIDER_ADAPTER_IDS[resolvedProvider];

    for (const adapterId of adapterIds) {
      try {
        const snapshot = await fetchAdapterSnapshotStep(adapterId);
        if (!snapshot) {
          results.push({ source: adapterId, skipped: true });
          continue;
        }

        const source =
          adapterId === "nsw_fuelcheck" ? "nsw_fuelcheck" : snapshot.source;
        const existingActive = await countActiveStationsStep(source);

        for (const batch of chunkArray(
          snapshot.stations,
          RECONCILE_PERSIST_CHUNK_SIZE,
        )) {
          await upsertStationsChunkStep(batch);
        }
        for (const batch of chunkArray(
          snapshot.prices,
          RECONCILE_PERSIST_CHUNK_SIZE,
        )) {
          await persistPriceChangesChunkStep(batch);
        }
        const tomorrowRows = snapshot.tomorrowPrices ?? [];
        for (const batch of chunkArray(
          tomorrowRows,
          RECONCILE_PERSIST_CHUNK_SIZE,
        )) {
          await persistTomorrowPricesChunkStep(batch);
        }
        if (snapshot.source === "wa_fuelwatch") {
          await pruneExpiredTomorrowPricesStep("WA");
          if (tomorrowRows.length > 0) {
            await pruneWithdrawnTomorrowPricesStep({
              state: "WA",
              rows: tomorrowRows,
            });
          }
        }

        let prune: ReconcileAdapterResult["prune"];
        const completeRefresh = isCompleteProviderRefresh({
          fetchedStationCount: snapshot.stations.length,
          existingActiveStationCount: existingActive,
        });
        if (completeRefresh) {
          const reports = buildStationFuelReports(snapshot);
          let prunedTotal = 0;
          for (const chunk of chunkArray(
            reports,
            RECONCILE_PRUNE_REPORT_CHUNK_SIZE,
          )) {
            const { pruned } = await pruneUnreportedFuelsChunkStep(chunk);
            prunedTotal += pruned;
          }
          prune = {
            skipped: false,
            pruned: prunedTotal,
            fetched: snapshot.stations.length,
            existing: existingActive,
          };
        } else {
          prune = {
            skipped: true,
            pruned: 0,
            fetched: snapshot.stations.length,
            existing: existingActive,
          };
        }

        const threshold = SAFETY_THRESHOLDS[adapterId] ?? 100;
        const deactivation = await deactivateMissingStationsStep({
          source,
          activeCodes: snapshot.stations.map((station) => station.code),
          minCount: threshold,
        });

        results.push({
          source: adapterId,
          stations: snapshot.stations.length,
          prune,
          deactivated: deactivation.deactivated,
          fetched: deactivation.fetched,
          skipped: deactivation.skipped,
        });
      } catch (error) {
        const message = errorMessage(error);
        console.error(`Station reconcile failed for ${adapterId}`, error);
        await captureWorkflowErrorStep(error);
        errors.push({ step: "reconcile", source: adapterId, error: message });
        results.push({
          source: adapterId,
          skipped: false,
          error: message,
        });
      }
    }
  }

  const shouldRebuildSnapshots =
    params.step === "snapshots" ||
    (!params.skipSnapshots &&
      (params.step === "all" || params.step === "reconcile"));

  let rebuilt: ReconcileStationsWorkflowResult["rebuilt"] = [];
  if (shouldRebuildSnapshots) {
    try {
      rebuilt = await rebuildSnapshotsStep(targetStates);
    } catch (error) {
      const message = errorMessage(error);
      console.error("Snapshot rebuild failed", error);
      await captureWorkflowErrorStep(error);
      errors.push({ step: "snapshots", error: message });
    }
  }

  let history: ReconcileStationsWorkflowResult["history"] = null;
  if (params.step === "all" || params.step === "history") {
    try {
      history = await rebuildHistoryStep(targetStates);
    } catch (error) {
      const message = errorMessage(error);
      console.error("Price history rebuild failed", error);
      await captureWorkflowErrorStep(error);
      errors.push({ step: "history", error: message });
    }
  }

  return {
    success: errors.length === 0,
    provider: resolvedProvider,
    step: params.step,
    state: params.state,
    skipSnapshots: params.skipSnapshots,
    results,
    rebuilt,
    history,
    errors,
  };
}

export function assertValidReconcileWorkflowParams(
  params: ReconcileStationsWorkflowParams,
): void {
  if (!(RECONCILE_STEPS as readonly string[]).includes(params.step)) {
    throw new FatalError(`Invalid reconcile step: ${params.step}`);
  }
  if (!(params.provider in PROVIDER_STATES)) {
    throw new FatalError(`Invalid reconcile provider: ${params.provider}`);
  }
}