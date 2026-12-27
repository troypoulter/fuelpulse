import { describe, expect, it, vi } from "vitest";
import {
  SW_UPDATE_THROTTLE_MS,
  isUpdateThrottled,
  shouldReloadOnControllerChange,
} from "../src/lib/sw-register";

describe("service worker auto-update helpers", () => {
  it("reloads only when a controller was already active", () => {
    expect(shouldReloadOnControllerChange(true, false)).toBe(true);
    expect(shouldReloadOnControllerChange(false, false)).toBe(false);
    expect(shouldReloadOnControllerChange(true, true)).toBe(false);
  });

  it("throttles background update checks", () => {
    const now = 1_000_000;
    expect(isUpdateThrottled(now - 1_000, now)).toBe(true);
    expect(isUpdateThrottled(now - SW_UPDATE_THROTTLE_MS, now)).toBe(false);
    expect(isUpdateThrottled(now - SW_UPDATE_THROTTLE_MS - 1, now)).toBe(false);
  });

  it("registers the worker with updateViaCache none when supported", async () => {
    vi.resetModules();
    const register = vi.fn().mockResolvedValue({
      waiting: null,
      addEventListener: vi.fn(),
      update: vi.fn().mockResolvedValue(undefined),
    });
    const addControllerListener = vi.fn();
    vi.stubGlobal("navigator", {
      serviceWorker: {
        controller: {},
        register,
        addEventListener: addControllerListener,
      },
    });
    vi.stubGlobal("document", {
      readyState: "complete",
      visibilityState: "visible",
      addEventListener: vi.fn(),
    });
    vi.stubGlobal("window", {
      addEventListener: vi.fn(),
      location: { reload: vi.fn() },
    });

    const { registerServiceWorkerAutoUpdate } = await import(
      "../src/lib/sw-register"
    );
    registerServiceWorkerAutoUpdate();

    await Promise.resolve();

    expect(register).toHaveBeenCalledWith("/sw.js", {
      updateViaCache: "none",
    });
  });
});