import { afterEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn(async (_error: unknown) => undefined);

vi.mock("../lib/sentry", () => ({
  captureException,
  sentryIsInitialized: () => true,
}));

vi.mock("../lib/fuelApi/adapters", () => ({
  fuelAdapters: [
    {
      id: "nsw_fuelcheck",
      enabled: () => true,
      fetchAll: async () => {
        throw new Error("ingest boom");
      },
      fetchIncremental: async () => {
        throw new Error("ingest boom");
      },
    },
  ],
}));

vi.mock("../lib/snapshot", () => ({
  rebuildSnapshotsForStates: async () => {
    throw new Error("snapshot boom");
  },
}));

vi.mock("../lib/history", () => ({
  rebuildPriceHistory: async () => {
    throw new Error("history boom");
  },
}));

describe("pipeline error reporting", () => {
  afterEach(() => {
    captureException.mockClear();
  });

  it("captures ingest, snapshot, and history failures", async () => {
    const { ingestFuelPrices } = await import("../lib/fuelApi/ingest");
    const result = await ingestFuelPrices({ provider: "nsw_tas" });
    expect(result.success).toBe(false);
    expect(captureException).toHaveBeenCalled();
    const messages = captureException.mock.calls.map((call) => {
      const error = call[0] as unknown;
      return error instanceof Error ? error.message : String(error);
    });
    expect(messages).toEqual(
      expect.arrayContaining(["ingest boom", "snapshot boom", "history boom"]),
    );
  });

  it("captures reconcile, snapshot, and history failures", async () => {
    const { reconcileStations } = await import("../lib/fuelApi/reconcile");
    const result = await reconcileStations("nsw_tas");
    expect(result.success).toBe(false);
    const messages = captureException.mock.calls.map((call) => {
      const error = call[0] as unknown;
      return error instanceof Error ? error.message : String(error);
    });
    expect(messages).toEqual(
      expect.arrayContaining(["ingest boom", "snapshot boom", "history boom"]),
    );
  });
});
