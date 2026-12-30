import {
  persistFeed,
  deactivateMissingStations,
  countActiveStationsForSource,
  maybePruneRemovedFuels,
} from "./persist";
import { fuelAdapters } from "./adapters";
import { PROVIDER_ADAPTER_IDS, PROVIDER_STATES, type IngestProvider } from "./providers";
import { rebuildSnapshotsForStates } from "../snapshot";
import { rebuildPriceHistory } from "../history";
import { isAuState } from "../states";
import { errorMessage } from "../retry";
import { captureException } from "../sentry";
import { type ReconcileStep, SAFETY_THRESHOLDS, providerForState } from "./reconcile-shared";

export {
  RECONCILE_STEPS,
  type ReconcileStep,
  SAFETY_THRESHOLDS,
  STATE_PROVIDER,
  parseReconcileStep,
  parseSkipSnapshots,
  providerForState,
} from "./reconcile-shared";

export async function reconcileStations(
  provider: IngestProvider = "all",
  options?: {
    step?: ReconcileStep;
    state?: import("../states").AuState | null;
    skipSnapshots?: boolean;
  },
) {
  const step = options?.step ?? "all";
  const state = options?.state && isAuState(options.state) ? options.state : null;
  const resolvedProvider = state ? providerForState(state) : provider;
  const targetStates = state ? [state] : PROVIDER_STATES[resolvedProvider];
  const results = [];
  const errors: Array<{ step: string; source?: string; error: string }> = [];

  if (step === "all" || step === "reconcile") {
    const allowed = new Set(PROVIDER_ADAPTER_IDS[resolvedProvider]);
    const adapters = fuelAdapters.filter((adapter) => allowed.has(adapter.id));

    for (const adapter of adapters) {
      if (!adapter.enabled()) {
        results.push({ source: adapter.id, skipped: true, reason: "disabled" });
        continue;
      }
      try {
        const snapshot = await adapter.fetchAll();
        if (!snapshot) {
          results.push({ source: adapter.id, skipped: true });
          continue;
        }

        const source = adapter.id === "nsw_fuelcheck" ? "nsw_fuelcheck" : snapshot.source;
        const existingActive = await countActiveStationsForSource(source);
        await persistFeed(snapshot);
        const prune = await maybePruneRemovedFuels(snapshot, existingActive);
        const threshold = SAFETY_THRESHOLDS[adapter.id] ?? 100;
        const deactivation = await deactivateMissingStations(
          source,
          snapshot.stations.map((station) => ({ code: station.code, state: station.state })),
          threshold,
        );
        results.push({
          source: adapter.id,
          stations: snapshot.stations.length,
          prune,
          ...deactivation,
        });
      } catch (error) {
        const message = errorMessage(error);
        console.error(`Station reconcile failed for ${adapter.id}`, error);
        await captureException(error);
        errors.push({ step: "reconcile", source: adapter.id, error: message });
        results.push({
          source: adapter.id,
          skipped: false,
          error: message,
        });
      }
    }
  }

  const shouldRebuildSnapshots =
    step === "snapshots" || (!options?.skipSnapshots && (step === "all" || step === "reconcile"));

  let rebuilt: Awaited<ReturnType<typeof rebuildSnapshotsForStates>> = [];
  if (shouldRebuildSnapshots) {
    try {
      rebuilt = await rebuildSnapshotsForStates(targetStates);
    } catch (error) {
      const message = errorMessage(error);
      console.error("Snapshot rebuild failed", error);
      await captureException(error);
      errors.push({ step: "snapshots", error: message });
    }
  }

  let history: Awaited<ReturnType<typeof rebuildPriceHistory>> | null = null;
  if (step === "all" || step === "history") {
    try {
      history = await rebuildPriceHistory({ states: targetStates });
    } catch (error) {
      const message = errorMessage(error);
      console.error("Price history rebuild failed", error);
      await captureException(error);
      errors.push({ step: "history", error: message });
    }
  }

  return {
    success: errors.length === 0,
    provider: resolvedProvider,
    step,
    state,
    skipSnapshots: Boolean(options?.skipSnapshots),
    results,
    rebuilt,
    history,
    errors,
  };
}
