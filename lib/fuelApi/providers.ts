import type { AuState } from "../states";

export const INGEST_PROVIDERS = ["nsw_tas", "wa", "vic", "qld", "sa", "all"] as const;

export type IngestProvider = (typeof INGEST_PROVIDERS)[number];

const LEGACY_INGEST_PROVIDER_ALIASES: Record<string, IngestProvider> = {
  qld_sa_nt: "qld",
};

export const PROVIDER_ADAPTER_IDS: Record<IngestProvider, string[]> = {
  nsw_tas: ["nsw_fuelcheck"],
  wa: ["wa_fuelwatch"],
  vic: ["vic_servo_saver"],
  qld: ["informed_sources"],
  sa: ["informed_sources_sa"],
  all: [
    "nsw_fuelcheck",
    "wa_fuelwatch",
    "vic_servo_saver",
    "informed_sources",
    "informed_sources_sa",
  ],
};

export const PROVIDER_STATES: Record<IngestProvider, AuState[]> = {
  nsw_tas: ["NSW", "ACT", "TAS"],
  wa: ["WA"],
  vic: ["VIC"],
  qld: ["QLD"],
  sa: ["SA"],
  all: ["NSW", "ACT", "TAS", "WA", "VIC", "QLD", "SA", "NT"],
};

export function parseIngestProvider(value: string | null | undefined): IngestProvider | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  const resolved = LEGACY_INGEST_PROVIDER_ALIASES[normalized] ?? normalized;
  return (INGEST_PROVIDERS as readonly string[]).includes(resolved)
    ? (resolved as IngestProvider)
    : null;
}
