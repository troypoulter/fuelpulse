/** @vitest-environment jsdom */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfflineBanner } from "../src/components/offline-banner";
import { SNAPSHOT_STORAGE_PREFIX } from "../lib/prefs";

function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: online,
  });
}

describe("OfflineBanner", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setOnline(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("stays hidden while the browser is online", () => {
    render(<OfflineBanner />);
    expect(screen.queryByTestId("offline-banner")).toBeNull();
  });

  it("shows saved-price age from the latest cached snapshot when offline", async () => {
    const updatedAt = new Date(Date.now() - 12 * 60_000).toISOString();
    window.localStorage.setItem(
      `${SNAPSHOT_STORAGE_PREFIX}NSW`,
      JSON.stringify({
        state: "NSW",
        etag: '"abc"',
        stationCount: 0,
        updatedAt,
        lastCheckedAt: updatedAt,
        stations: [],
      }),
    );
    setOnline(false);
    render(<OfflineBanner />);
    window.dispatchEvent(new Event("offline"));

    expect((await screen.findByTestId("offline-banner")).textContent).toContain(
      "Offline — showing saved prices from 12m ago",
    );
  });

  it("asks the user to reconnect when offline with no cached snapshot", async () => {
    setOnline(false);
    render(<OfflineBanner />);
    expect((await screen.findByTestId("offline-banner")).textContent).toContain(
      "Offline — reconnect to load fuel prices",
    );
  });

  it("hides again when the browser comes back online", async () => {
    setOnline(false);
    render(<OfflineBanner />);
    expect(await screen.findByTestId("offline-banner")).toBeTruthy();

    setOnline(true);
    window.dispatchEvent(new Event("online"));
    await waitFor(() => {
      expect(screen.queryByTestId("offline-banner")).toBeNull();
    });
  });
});
