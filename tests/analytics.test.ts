import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capture = vi.fn();
const init = vi.fn();

vi.mock("posthog-js", () => ({
  default: {
    init,
    capture,
  },
}));

describe("analytics", () => {
  beforeEach(() => {
    vi.resetModules();
    capture.mockClear();
    init.mockClear();
    vi.stubEnv("VITE_POSTHOG_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("does not initialise PostHog without VITE_POSTHOG_KEY", async () => {
    const { initAnalytics, analytics, isAnalyticsReady } = await import(
      "../src/lib/analytics"
    );
    initAnalytics();
    expect(init).not.toHaveBeenCalled();
    expect(isAnalyticsReady()).toBe(false);
    analytics.fuelTypeChanged("E10");
    expect(capture).not.toHaveBeenCalled();
  });

  it("initialises and captures events when the key is set", async () => {
    vi.stubEnv("VITE_POSTHOG_KEY", "phc_test");
    vi.stubEnv("VITE_POSTHOG_HOST", "https://us.i.posthog.com");
    vi.stubGlobal("window", {});

    const { initAnalytics, analytics, isAnalyticsReady } = await import(
      "../src/lib/analytics"
    );
    initAnalytics();

    expect(init).toHaveBeenCalledWith(
      "phc_test",
      expect.objectContaining({
        api_host: "https://us.i.posthog.com",
        capture_pageview: "history_change",
        autocapture: false,
        disable_session_recording: true,
        person_profiles: "identified_only",
      }),
    );
    expect(isAnalyticsReady()).toBe(true);

    analytics.tabSwitched("map");
    expect(capture).toHaveBeenCalledWith("tab_switched", { tab: "map" });
  });
});