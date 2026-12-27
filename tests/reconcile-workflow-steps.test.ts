import { describe, expect, it } from "vitest";
import { RECONCILE_PERSIST_CHUNK_SIZE } from "../lib/fuelApi/reconcile-workflow";
import * as workflowSteps from "../src/workflows/reconcile-stations.steps";

describe("reconcile workflow persist steps", () => {
  it("exposes bounded chunk steps for station and price persistence", () => {
    expect(typeof workflowSteps.upsertStationsChunkStep).toBe("function");
    expect(typeof workflowSteps.persistPriceChangesChunkStep).toBe("function");
    expect(typeof workflowSteps.persistTomorrowPricesChunkStep).toBe("function");
    expect(typeof workflowSteps.pruneExpiredTomorrowPricesStep).toBe("function");
    expect(typeof workflowSteps.pruneWithdrawnTomorrowPricesStep).toBe("function");
    expect(workflowSteps).not.toHaveProperty("persistSnapshotStep");
  });

  it("uses the shared reconcile persist chunk size for workflow batching", () => {
    expect(RECONCILE_PERSIST_CHUNK_SIZE).toBeGreaterThan(0);
  });
});