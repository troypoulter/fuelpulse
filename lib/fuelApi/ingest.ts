import { persistFeed, countActiveStationsForSource, maybePruneRemovedFuels } from "./persist";
import { fuelAdapters } from "./adapters";
import { PROVIDER_ADAPTER_IDS, PROVIDER_STATES, type IngestProvider } from "./providers";
import { rebuildSnapshotsForStates } from "../snapshot";
import { rebuildPriceHistory } from "../history";
import { errorMessage } from "../retry";
import { captureException } from "../sentry";
import {
  getNswIncrementalNeedsFull,
  nswIngestUsesIncremental,
  setNswIncrementalNeedsFull,
} from "./nsw-ingest-recovery";

export async function ingestFuelPrices(options?: {
  incremental?: boolean;
  forceFull?: boolean;
  provider?: IngestProvider;
}) {
  const provider = options?.provider ?? "all";
  const allowed = new Set(PROVIDER_ADAPTER_IDS[provider]);
  const adapters = fuelAdapters.filter((adapter) => allowed.has(adapter.id));
  const results = [];
  const errors: Array<{ step: string; source?: string; error: string }> = [];
  const nswNeedsFullRecovery =
    options?.incremental && !options?.forceFull ? await getNswIncrementalNeedsFull() : false;

  for (const adapter of adapters) {
    if (!adapter.enabled()) {
      results.push({ source: adapter.id, skipped: true, reason: "disabled" });
      continue;
    }

    const requestedIncremental = Boolean(options?.incremental && adapter.fetchIncremental);
    const incremental =
      adapter.id === "nsw_fuelcheck"
        ? nswIngestUsesIncremental({
            requestedIncremental,
            forceFull: options?.forceFull,
            needsFullRecovery: nswNeedsFullRecovery,
          })
        : requestedIncremental;

    try {
      const snapshot = incremental ? await adapter.fetchIncremental?.() : await adapter.fetchAll();
      if (!snapshot) {
        results.push({ source: adapter.id, skipped: true });
        continue;
      }
      const existingActive = incremental ? 0 : await countActiveStationsForSource(snapshot.source);
      const persisted = await persistFeed(snapshot);
      const prune = incremental
        ? { skipped: true, pruned: 0, reason: "incremental" }
        : await maybePruneRemovedFuels(snapshot, existingActive);
      results.push({ source: adapter.id, skipped: false, ...persisted, prune });
      if (adapter.id === "nsw_fuelcheck" && !incremental) {
        await setNswIncrementalNeedsFull(false);
      }
    } catch (error) {
      const message = errorMessage(error);
      console.error(`Fuel ingest failed for ${adapter.id}`, error);
      await captureException(error);
      if (
        adapter.id === "nsw_fuelcheck" &&
        requestedIncremental &&
        incremental &&
        !options?.forceFull
      ) {
        await setNswIncrementalNeedsFull(true);
      }
      errors.push({ step: "ingest", source: adapter.id, error: message });
      results.push({
        source: adapter.id,
        skipped: false,
        error: message,
      });
    }
  }

  const persisted = results.filter(
    (result) => result.skipped === false && !("error" in result && result.error),
  );
  const changedPrices = persisted.reduce(
    (sum, result) => sum + Number("changedPrices" in result ? result.changedPrices : 0),
    0,
  );

  let rebuilt: Awaited<ReturnType<typeof rebuildSnapshotsForStates>> = [];
  if (persisted.length > 0) {
    try {
      rebuilt = await rebuildSnapshotsForStates(PROVIDER_STATES[provider]);
    } catch (error) {
      const message = errorMessage(error);
      console.error("Snapshot rebuild failed", error);
      await captureException(error);
      errors.push({ step: "snapshots", error: message });
    }
  }

  let history: Awaited<ReturnType<typeof rebuildPriceHistory>> | null = null;
  if (changedPrices > 0) {
    try {
      history = await rebuildPriceHistory({ states: PROVIDER_STATES[provider] });
    } catch (error) {
      const message = errorMessage(error);
      console.error("Price history rebuild failed", error);
      await captureException(error);
      errors.push({ step: "history", error: message });
    }
  }
  return {
    success: errors.length === 0,
    provider,
    results,
    rebuilt,
    history,
    errors,
  };
}
