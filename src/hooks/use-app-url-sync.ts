import { useNavigate } from "@tanstack/react-router";
import { useCallback, useRef } from "react";
import { appUrlStateToNavigateSearch } from "@/lib/app-url-router-search";
import {
  appUrlStateFromRuntime,
  serializeAppUrlSearch,
  type AppUrlState,
} from "@/lib/url-state";
import type { AppTab } from "@/lib/url-state";
import type { StationFilterState } from "@/lib/station-filters";

export type RuntimeUrlSnapshot = {
  tab: AppTab;
  fuelType: string;
  stationId: number | null;
  lat: number;
  lng: number;
  zoom?: number;
  location: string;
  filters: StationFilterState;
  truePrice: boolean;
  tankSize: number;
  consumption: number;
  sortBy: string;
  area?: string | null;
  range: 30 | 90;
};

export type UrlCommitMode = "replace" | "push" | "debounced-replace";

const MAP_URL_DEBOUNCE_MS = 350;

export function useAppUrlNavigation(routePath: "/" | "/search") {
  const navigate = useNavigate();
  const debounceRef = useRef<number | null>(null);
  const lastSerializedRef = useRef<string>("");
  const sheetPushedRef = useRef(false);
  const skipUrlReconcileRef = useRef(false);

  const commit = useCallback(
    (snapshot: RuntimeUrlSnapshot, mode: UrlCommitMode) => {
      const fullSearch = appUrlStateFromRuntime(snapshot);
      const serialized = JSON.stringify(serializeAppUrlSearch(fullSearch));

      const run = () => {
        if (serialized === lastSerializedRef.current) return;
        lastSerializedRef.current = serialized;
        skipUrlReconcileRef.current = true;
        void navigate({
          to: routePath,
          search: appUrlStateToNavigateSearch(
            fullSearch,
          ) as unknown as AppUrlState,
          replace: mode !== "push",
        });
      };

      if (mode === "debounced-replace") {
        if (debounceRef.current != null) window.clearTimeout(debounceRef.current);
        debounceRef.current = window.setTimeout(run, MAP_URL_DEBOUNCE_MS);
        return;
      }

      if (debounceRef.current != null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      run();
    },
    [navigate, routePath],
  );

  const markSheetPushed = useCallback(() => {
    sheetPushedRef.current = true;
  }, []);

  const closeSheetWithHistory = useCallback(() => {
    if (sheetPushedRef.current) {
      sheetPushedRef.current = false;
      window.history.back();
      return true;
    }
    return false;
  }, []);

  const seedSerialized = useCallback((snapshot: RuntimeUrlSnapshot) => {
    lastSerializedRef.current = JSON.stringify(
      serializeAppUrlSearch(appUrlStateFromRuntime(snapshot)),
    );
  }, []);

  return {
    commit,
    markSheetPushed,
    closeSheetWithHistory,
    seedSerialized,
    skipUrlReconcileRef,
  };
}