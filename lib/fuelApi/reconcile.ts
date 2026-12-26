import { persistFeed, deactivateMissingStations } from "./persist";
import { fuelAdapters } from "./adapters";
import {
  PROVIDER_ADAPTER_IDS,
  PROVIDER_STATES,
  type IngestProvider,
} from "./providers";
import { rebuildSnapshotsForStates } from "../snapshot";
import { rebuildPriceHistory } from "../history";

const SAFETY_THRESHOLDS: Record<string, number> = {
  nsw_fuelcheck: 1500,
  wa_fuelwatch: 300,
  vic_servo_saver: 800,
  informed_sources: 800,
};

export async function reconcileStations(provider: IngestProvider = "all") {
  const results = [];
  const allowed = new Set(PROVIDER_ADAPTER_IDS[provider]);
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

  const rebuilt = await rebuildSnapshotsForStates(PROVIDER_STATES[provider]);
  try {
    await rebuildPriceHistory({ states: PROVIDER_STATES[provider] });
  } catch (error) {
    console.error("Price history rebuild failed", error);
  }
  return { success: true, provider, results, rebuilt };
}
