import {
  persistFeed,
  deactivateMissingStations,
  countActiveStationsForSource,
  maybePruneRemovedFuels,
} from "./persist";
import { fuelAdapters } from "./adapters";
import {
  PROVIDER_ADAPTER_IDS,
  PROVIDER_STATES,
  type IngestProvider,
} from "./providers";
import { rebuildSnapshotsForStates } from "../snapshot";
import { rebuildPriceHistory } from "../history";
import type { AuState } from "../states";
import { isAuState } from "../states";
import { errorMessage } from "../retry";
import { captureException } from "../sentry";

const SAFETY_THRESHOLDS: Record<string, number> = {
  nsw_fuelcheck: 1500,
  wa_fuelwatch: 300,
  vic_servo_saver: 800,
  informed_sources: 800,
};

export const RECONCILE_STEPS = ["all", "reconcile", "snapshots", "history"] as const;
export type ReconcileStep = (typeof RECONCILE_STEPS)[number];

const STATE_PROVIDER: Record<AuState, IngestProvider> = {
  NSW: "nsw_tas",
  ACT: "nsw_tas",
  TAS: "nsw_tas",
  WA: "wa",
  VIC: "vic",
  QLD: "qld_sa_nt",
  SA: "qld_sa_nt",
  NT: "qld_sa_nt",
};

export function parseReconcileStep(
  value: string | null | undefined,
): ReconcileStep {
  if (!value) return "all";
  const normalized = value.trim().toLowerCase();
  return (RECONCILE_STEPS as readonly string[]).includes(normalized)
    ? (normalized as ReconcileStep)
    : "all";
}

export function parseSkipSnapshots(value: string | null | undefined): boolean {
  if (!value) return false;
  return ["1", "true", "yes"].includes(value.trim().toLowerCase());
}

export function providerForState(state: AuState): IngestProvider {
  return STATE_PROVIDER[state];
}

export async function reconcileStations(
  provider: IngestProvider = "all",
  options?: {
    step?: ReconcileStep;
    state?: AuState | null;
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

        const source =
          adapter.id === "nsw_fuelcheck" ? "nsw_fuelcheck" : snapshot.source;
        const existingActive = await countActiveStationsForSource(source);
        await persistFeed(snapshot);
        const prune = await maybePruneRemovedFuels(snapshot, existingActive);
        const threshold = SAFETY_THRESHOLDS[adapter.id] ?? 100;
        const deactivation = await deactivateMissingStations(
          source,
          snapshot.stations.map((station) => station.code),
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
    step === "snapshots" ||
    (!options?.skipSnapshots && (step === "all" || step === "reconcile"));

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
