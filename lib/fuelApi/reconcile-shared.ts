import type { IngestProvider } from "./providers";
import type { AuState } from "../states";

export const RECONCILE_STEPS = ["all", "reconcile", "snapshots", "history"] as const;
export type ReconcileStep = (typeof RECONCILE_STEPS)[number];

export const SAFETY_THRESHOLDS: Record<string, number> = {
  nsw_fuelcheck: 1500,
  wa_fuelwatch: 300,
  vic_servo_saver: 800,
  informed_sources: 800,
  informed_sources_sa: 500,
};

export const STATE_PROVIDER: Record<AuState, IngestProvider> = {
  NSW: "nsw_tas",
  ACT: "nsw_tas",
  TAS: "nsw_tas",
  WA: "wa",
  VIC: "vic",
  QLD: "qld",
  SA: "sa",
  NT: "qld",
};

export function parseReconcileStep(value: string | null | undefined): ReconcileStep {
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
