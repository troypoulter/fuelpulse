import { FatalError, RetryableError } from "workflow";
import { fuelAdapters } from "@/lib/fuelApi/adapters";
import { RECONCILE_PERSIST_CHUNK_SIZE } from "@/lib/fuelApi/reconcile-workflow";
import { chunkArray } from "@/lib/chunk";
import { errorMessage, isTransientError } from "@/lib/retry";
import type { FeedSnapshot } from "@/lib/fuelApi/types";
import {
  countActiveStationsForSource,
  deactivateMissingStations,
  persistPriceChanges,
  persistTomorrowPrices,
  pruneExpiredTomorrowPrices,
  pruneUnreportedFuelsForReports,
  pruneWithdrawnTomorrowPrices,
  upsertStations,
  type StationReportedFuels,
} from "@/lib/fuelApi/persist";
import { rebuildSnapshotsForStates } from "@/lib/snapshot";
import { rebuildPriceHistory } from "@/lib/history";
import type { AuState } from "@/lib/states";
import { captureException } from "@/lib/sentry";

function rethrowAsWorkflowError(error: unknown): never {
  if (error instanceof FatalError) throw error;
  const message = errorMessage(error);
  if (isTransientError(error) || /\b429\b|too many requests/i.test(message)) {
    throw new RetryableError(message);
  }
  throw error;
}

export async function fetchAdapterSnapshotStep(adapterId: string) {
  "use step";
  const adapter = fuelAdapters.find((item) => item.id === adapterId);
  if (!adapter) {
    throw new FatalError(`Unknown fuel adapter: ${adapterId}`);
  }
  if (!adapter.enabled()) return null;
  try {
    return await adapter.fetchAll();
  } catch (error) {
    rethrowAsWorkflowError(error);
  }
}

export async function countActiveStationsStep(source: string) {
  "use step";
  return countActiveStationsForSource(source);
}

export async function persistSnapshotStep(snapshot: FeedSnapshot) {
  "use step";
  for (const batch of chunkArray(snapshot.stations, RECONCILE_PERSIST_CHUNK_SIZE)) {
    await upsertStations(batch);
  }
  for (const batch of chunkArray(snapshot.prices, RECONCILE_PERSIST_CHUNK_SIZE)) {
    await persistPriceChanges(batch);
  }
  const tomorrowRows = snapshot.tomorrowPrices ?? [];
  for (const batch of chunkArray(tomorrowRows, RECONCILE_PERSIST_CHUNK_SIZE)) {
    await persistTomorrowPrices(batch);
  }
  if (snapshot.source === "wa_fuelwatch") {
    await pruneExpiredTomorrowPrices("WA");
    if (tomorrowRows.length > 0) {
      await pruneWithdrawnTomorrowPrices("WA", tomorrowRows);
    }
  }
  return { stations: snapshot.stations.length, prices: snapshot.prices.length };
}

export async function pruneUnreportedFuelsChunkStep(reports: StationReportedFuels[]) {
  "use step";
  return pruneUnreportedFuelsForReports(reports);
}

export async function deactivateMissingStationsStep(options: {
  source: string;
  activeCodes: string[];
  minCount: number;
}) {
  "use step";
  return deactivateMissingStations(
    options.source,
    options.activeCodes,
    options.minCount,
  );
}

export async function rebuildSnapshotsStep(states: AuState[]) {
  "use step";
  return rebuildSnapshotsForStates(states);
}

export async function rebuildHistoryStep(states: AuState[]) {
  "use step";
  return rebuildPriceHistory({ states });
}

export async function captureWorkflowErrorStep(error: unknown) {
  "use step";
  await captureException(error);
}