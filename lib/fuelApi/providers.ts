import type { AuState } from "../states";

export const INGEST_PROVIDERS = ["nsw_tas", "wa", "vic", "qld_sa_nt", "all"] as const;

export type IngestProvider = (typeof INGEST_PROVIDERS)[number];

export const PROVIDER_ADAPTER_IDS: Record<IngestProvider, string[]> = {
  nsw_tas: ["nsw_fuelcheck"],
  wa: ["wa_fuelwatch"],
  vic: ["vic_servo_saver"],
  qld_sa_nt: ["informed_sources"],
  all: ["nsw_fuelcheck", "wa_fuelwatch", "vic_servo_saver", "informed_sources"],
};

export const PROVIDER_STATES: Record<IngestProvider, AuState[]> = {
  nsw_tas: ["NSW", "ACT", "TAS"],
  wa: ["WA"],
  vic: ["VIC"],
  // SA and NT stay in informed_sources REGIONS for easy re-enable when the token covers them.
  qld_sa_nt: ["QLD"],
  all: ["NSW", "ACT", "TAS", "WA", "VIC", "QLD", "SA", "NT"],
};

export function parseIngestProvider(value: string | null | undefined): IngestProvider | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return (INGEST_PROVIDERS as readonly string[]).includes(normalized)
    ? (normalized as IngestProvider)
    : null;
}
