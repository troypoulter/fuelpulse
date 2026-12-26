import { persistFeed, deactivateMissingStations } from "./persist";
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

export function providerForState(state: AuState): IngestProvider {
  return STATE_PROVIDER[state];
}

export async function reconcileStations(
  provider: IngestProvider = "all",
  options?: {
    step?: ReconcileStep;
    state?: AuState | null;
  },
) {
  const step = options?.step ?? "all";
  const state = options?.state && isAuState(options.state) ? options.state : null;
  const resolvedProvider = state ? providerForState(state) : provider;
  const targetStates = state ? [state] : PROVIDER_STATES[resolvedProvider];
  const results = [];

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

        await persistFeed(snapshot);
        const threshold = SAFETY_THRESHOLDS[adapter.id] ?? 100;
        const deactivation = await deactivateMissingStations(
          adapter.id === "nsw_fuelcheck" ? "nsw_fuelcheck" : snapshot.source,
          snapshot.stations.map((station) => station.code),
          threshold,
        );
        results.push({
          source: adapter.id,
          stations: snapshot.stations.length,
          ...deactivation,
        });
      } catch (error) {
        console.error(`Station reconcile failed for ${adapter.id}`, error);
        results.push({
          source: adapter.id,
          skipped: false,
          error: error instanceof Error ? error.message : "unknown error",
        });
      }
    }
  }

  const rebuilt =
    step === "all" || step === "reconcile" || step === "snapshots"
      ? await rebuildSnapshotsForStates(targetStates)
      : [];

  let history: { rows: number } | null = null;
  if (step === "all" || step === "history") {
    try {
      history = await rebuildPriceHistory({ states: targetStates });
    } catch (error) {
      console.error("Price history rebuild failed", error);
    }
  }

  return {
    success: true,
    provider: resolvedProvider,
    step,
    state,
    results,
    rebuilt,
    history,
  };
}
