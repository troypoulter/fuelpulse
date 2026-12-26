/** @vitest-environment jsdom */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallPrompt } from "../src/components/install-prompt";
import {
  INSTALL_DISMISS_KEY,
  INSTALL_DISMISS_MS,
  IOS_INSTALL_HINT,
} from "../lib/pwa-install";

function stubMatchMedia(standalone: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes("display-mode: standalone") ? standalone : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    }),
  });
}

function stubNavigator(options: {
  userAgent?: string;
  standalone?: boolean;
  platform?: string;
  maxTouchPoints?: number;
}) {
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value: options.userAgent ?? "Mozilla/5.0 Chrome/120.0.0.0",
  });
  Object.defineProperty(window.navigator, "platform", {
    configurable: true,
    value: options.platform ?? "Linux x86_64",
  });
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    configurable: true,
    value: options.maxTouchPoints ?? 0,
  });
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: options.standalone ?? false,
  });
}

describe("InstallPrompt", () => {
  beforeEach(() => {
    window.localStorage.clear();
    stubMatchMedia(false);
    stubNavigator({});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("captures the Chromium install prompt and triggers prompt() from Install", async () => {
    const user = userEvent.setup();
    render(<InstallPrompt />);
    expect(screen.queryByTestId("install-prompt")).toBeNull();

    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = new Event("beforeinstallprompt") as Event & {
      prompt: () => Promise<void>;
    };
    const preventDefault = vi.spyOn(event, "preventDefault");
    event.prompt = prompt;
    window.dispatchEvent(event);

    expect(preventDefault).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Install" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Install" }));
    expect(prompt).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByTestId("install-prompt")).toBeNull();
    });
  });

  it("shows the iOS Add to Home Screen hint when not standalone", async () => {
    stubNavigator({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      platform: "iPhone",
      standalone: false,
    });
    render(<InstallPrompt />);
    expect(await screen.findByText(IOS_INSTALL_HINT)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
  });

  it("persists dismissal for 14 days", async () => {
    const user = userEvent.setup();
    stubNavigator({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      platform: "iPhone",
    });
    const { unmount } = render(<InstallPrompt />);
    expect(await screen.findByTestId("install-prompt")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Dismiss install prompt" }));
    expect(screen.queryByTestId("install-prompt")).toBeNull();
    const dismissedAt = Number(window.localStorage.getItem(INSTALL_DISMISS_KEY));
    expect(Number.isFinite(dismissedAt)).toBe(true);

    unmount();
    render(<InstallPrompt />);
    expect(screen.queryByTestId("install-prompt")).toBeNull();

    window.localStorage.setItem(
      INSTALL_DISMISS_KEY,
      String(Date.now() - INSTALL_DISMISS_MS - 1),
    );
    cleanup();
    render(<InstallPrompt />);
    expect(await screen.findByTestId("install-prompt")).toBeTruthy();
  });

  it("hides when already installed or running standalone", async () => {
    stubMatchMedia(true);
    stubNavigator({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      standalone: true,
    });
    render(<InstallPrompt />);
    expect(screen.queryByTestId("install-prompt")).toBeNull();

    cleanup();
    stubMatchMedia(false);
    stubNavigator({ standalone: false });
    render(<InstallPrompt />);
    const event = new Event("beforeinstallprompt") as Event & {
      prompt: () => Promise<void>;
    };
    event.prompt = vi.fn().mockResolvedValue(undefined);
    window.dispatchEvent(event);
    expect(await screen.findByTestId("install-prompt")).toBeTruthy();

    window.dispatchEvent(new Event("appinstalled"));
    await waitFor(() => {
      expect(screen.queryByTestId("install-prompt")).toBeNull();
    });
  });
});
