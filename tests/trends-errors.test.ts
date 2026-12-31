import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/history", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/history")>();
  return {
    ...actual,
    readDailyHistory: vi.fn(),
  };
});

vi.mock("../lib/fallback-db", () => ({
  getFallbackDb: vi.fn(async () => null),
  readCommittedSnapshotRow: vi.fn(async () => null),
}));

describe("trends database failures", () => {
  afterEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("does not cache a database failure as an empty success payload", async () => {
    const history = await import("../lib/history");
    const trends = await import("../lib/trends");
    trends.resetTrendsCache();

    vi.mocked(history.readDailyHistory).mockRejectedValueOnce(new Error("SQLITE_BUSY"));

    await expect(
      trends.getPriceTrends({
        state: "WA",
        fuelType: "U91",
        days: 90,
        region: "perth",
      }),
    ).rejects.toThrow(/SQLITE_BUSY/);

    vi.mocked(history.readDailyHistory).mockResolvedValueOnce({
      region: {
        key: "perth",
        label: "Perth",
        state: "WA",
        kind: "capital",
      } as Awaited<ReturnType<typeof history.readDailyHistory>>["region"],
      series: [],
      fallback: false,
    });

    const recovered = await trends.getPriceTrends({
      state: "WA",
      fuelType: "U91",
      days: 90,
      region: "perth",
    });
    expect(recovered.payload.source).toBe("empty");
    expect(history.readDailyHistory).toHaveBeenCalledTimes(2);
  });

  it("returns 503 with no-store caching for trends outages", async () => {
    const { trendsUnavailableResponse, TRENDS_NO_STORE } = await import("../lib/trends");
    const response = trendsUnavailableResponse();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe(TRENDS_NO_STORE);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      error: "Price trends unavailable",
    });
  });
});
