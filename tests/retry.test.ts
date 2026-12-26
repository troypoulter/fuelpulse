import { describe, expect, it, vi } from "vitest";
import { isTransientError, withTransientRetry } from "../lib/retry";

describe("transient retry helper", () => {
  it("detects Turso 502/503 and network failures", () => {
    expect(isTransientError(new Error("Server returned HTTP status 502"))).toBe(
      true,
    );
    expect(isTransientError({ status: 503, message: "unavailable" })).toBe(true);
    expect(isTransientError(new Error("fetch failed"))).toBe(true);
    expect(isTransientError(new Error("UNIQUE constraint failed"))).toBe(false);
  });

  it("retries transient failures up to three attempts", async () => {
    const work = vi
      .fn()
      .mockRejectedValueOnce(new Error("HTTP status 502"))
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce("ok");

    await expect(
      withTransientRetry(work, { attempts: 3, baseDelayMs: 1 }),
    ).resolves.toBe("ok");
    expect(work).toHaveBeenCalledTimes(3);
  });

  it("does not retry permanent errors", async () => {
    const work = vi.fn().mockRejectedValue(new Error("no such table"));
    await expect(
      withTransientRetry(work, { attempts: 3, baseDelayMs: 1 }),
    ).rejects.toThrow("no such table");
    expect(work).toHaveBeenCalledTimes(1);
  });
});
