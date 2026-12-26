import { describe, expect, it } from "vitest";
import { sentryIsInitialized } from "../lib/sentry";

describe("Sentry capture gating", () => {
  it("skips capture when Sentry reports it is not initialized", () => {
    expect(sentryIsInitialized({ isInitialized: () => false })).toBe(false);
    expect(sentryIsInitialized({ isInitialized: () => true })).toBe(true);
    expect(sentryIsInitialized({})).toBe(true);
    expect(sentryIsInitialized(null)).toBe(false);
  });
});
