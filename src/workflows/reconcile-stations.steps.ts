import { FatalError, RetryableError } from "workflow";
import { fuelAdapters } from "@/lib/fuelApi/adapters";
import { errorMessage, isTransientError } from "@/lib/retry";
import type { FeedPrice, FeedStation } from "@/lib/fuelApi/types";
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

export async function upsertStationsChunkStep(stations: FeedStation[]) {
  "use step";
  await upsertStations(stations);
  return { count: stations.length };
}

export async function persistPriceChangesChunkStep(prices: FeedPrice[]) {
  "use step";
  return persistPriceChanges(prices);
}

export async function persistTomorrowPricesChunkStep(prices: FeedPrice[]) {
  "use step";
  return persistTomorrowPrices(prices);
}

export async function pruneExpiredTomorrowPricesStep(state = "WA") {
  "use step";
  return pruneExpiredTomorrowPrices(state);
}

export async function pruneWithdrawnTomorrowPricesStep(options: {
  state: string;
  rows: FeedPrice[];
}) {
  "use step";
  return pruneWithdrawnTomorrowPrices(options.state, options.rows);
}

export async function pruneUnreportedFuelsChunkStep(reports: StationReportedFuels[]) {
  "use step";
  return pruneUnreportedFuelsForReports(reports);
}

export async function deactivateMissingStationsStep(options: {
  source: string;
  fetchedStations: Array<{ code: string; state: string }>;
  minCount: number;
}) {
  "use step";
  return deactivateMissingStations(options.source, options.fetchedStations, options.minCount);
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
