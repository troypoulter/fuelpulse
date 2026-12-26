import { persistFeed } from "./persist";
import { fuelAdapters } from "./adapters";
import {
  PROVIDER_ADAPTER_IDS,
  PROVIDER_STATES,
  type IngestProvider,
} from "./providers";
import { rebuildSnapshotsForStates } from "../snapshot";
import { rebuildPriceHistory } from "../history";

export async function ingestFuelPrices(options?: {
  incremental?: boolean;
  provider?: IngestProvider;
}) {
  const provider = options?.provider ?? "all";
  const allowed = new Set(PROVIDER_ADAPTER_IDS[provider]);
  const adapters = fuelAdapters.filter((adapter) => allowed.has(adapter.id));
  const results = [];

  for (const adapter of adapters) {
    if (!adapter.enabled()) {
      results.push({ source: adapter.id, skipped: true, reason: "disabled" });
      continue;
    }

    try {
      const snapshot =
        options?.incremental && adapter.fetchIncremental
          ? await adapter.fetchIncremental()
          : await adapter.fetchAll();
      if (!snapshot) {
        results.push({ source: adapter.id, skipped: true });
        continue;
      }
      const persisted = await persistFeed(snapshot);
      results.push({ source: adapter.id, skipped: false, ...persisted });
    } catch (error) {
      console.error(`Fuel ingest failed for ${adapter.id}`, error);
      results.push({
        source: adapter.id,
        skipped: false,
        error: error instanceof Error ? error.message : "unknown error",
      });
    }
  }

  const rebuilt = await rebuildSnapshotsForStates(PROVIDER_STATES[provider]);
  let history: { rows: number } | null = null;
  try {
    history = await rebuildPriceHistory({ states: PROVIDER_STATES[provider] });
  } catch (error) {
    console.error("Price history rebuild failed", error);
  }
  return { success: true, provider, results, rebuilt, history };
}
