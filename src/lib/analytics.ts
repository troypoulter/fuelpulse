import posthog from "posthog-js";

let ready = false;

export function initAnalytics(): void {
  if (typeof window === "undefined" || ready) return;

  const key = import.meta.env.VITE_POSTHOG_KEY;
  if (!key) return;

  posthog.init(key, {
    api_host: import.meta.env.VITE_POSTHOG_HOST || "https://us.i.posthog.com",
    defaults: "2025-05-24",
    capture_pageview: "history_change",
    capture_pageleave: true,
    autocapture: false,
    disable_session_recording: true,
    capture_performance: { web_vitals: true },
    person_profiles: "identified_only",
  });

  ready = true;
}

export function isAnalyticsReady(): boolean {
  return ready;
}

function capture(event: string, properties?: Record<string, string | boolean>): void {
  if (typeof window === "undefined" || !ready) return;
  posthog.capture(event, properties);
}

export type AnalyticsTab = "map" | "list" | "trends" | "saved";

export const analytics = {
  fuelTypeChanged(fuel_type: string) {
    capture("fuel_type_changed", { fuel_type });
  },
  tabSwitched(tab: AnalyticsTab) {
    capture("tab_switched", { tab });
  },
  suburbSearched(options: { source: "quick_pick" | "search"; state?: string }) {
    capture("suburb_searched", {
      source: options.source,
      ...(options.state ? { state: options.state } : {}),
    });
  },
  stationSelected(options: {
    brand: string;
    fuel_type: string;
    is_open?: boolean;
  }) {
    capture("station_selected", {
      brand: options.brand,
      fuel_type: options.fuel_type,
      ...(options.is_open !== undefined ? { is_open: options.is_open } : {}),
    });
  },
  stationFavourited(options: { action: "added" | "removed"; brand: string }) {
    capture("station_favourited", options);
  },
  themeToggled(theme: "light" | "dark") {
    capture("theme_toggled", { theme });
  },
};