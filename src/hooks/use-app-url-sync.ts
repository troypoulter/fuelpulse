import { useNavigate } from "@tanstack/react-router";
import { useCallback, useRef } from "react";
import { appUrlStateToNavigateSearch } from "@/lib/app-url-router-search";
import {
  appUrlStateFromRuntime,
  parseAppUrlSearch,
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

export type UrlCommitMode = "replace" | "push";

export type UrlCommitOptions = {
  mode: UrlCommitMode;
  /** When false, viewport is omitted from the URL (map pan/zoom stays local). */
  includeViewport?: boolean;
};

export type AppRouteTarget =
  | { to: "/" }
  | { to: "/search" }
  | { to: "/stations/$slug"; slug: string };

function searchPayloadForNavigate(
  snapshot: RuntimeUrlSnapshot,
  includeViewport: boolean,
): AppUrlState {
  const runtime = appUrlStateFromRuntime(snapshot);
  const serialized = {
    ...serializeAppUrlSearch(runtime),
  };
  if (!includeViewport) {
    delete serialized.lat;
    delete serialized.lng;
    delete serialized.z;
    const stationCoords = serializeAppUrlSearch(runtime);
    if (runtime.station != null && stationCoords.lat !== undefined) {
      serialized.lat = stationCoords.lat;
      serialized.lng = stationCoords.lng;
      if (stationCoords.z !== undefined) serialized.z = stationCoords.z;
    }
  }
  return parseAppUrlSearch(serialized as Record<string, unknown>);
}

export function useAppUrlNavigation(route: AppRouteTarget) {
  const navigate = useNavigate();
  const lastSerializedRef = useRef<string>("");
  const sheetPushedRef = useRef(false);
  const skipUrlReconcileRef = useRef(false);

  const commit = useCallback(
    async (snapshot: RuntimeUrlSnapshot, options: UrlCommitOptions) => {
      const includeViewport = options.includeViewport === true;
      const search = searchPayloadForNavigate(snapshot, includeViewport);
      const serialized = JSON.stringify(serializeAppUrlSearch(search));

      if (serialized === lastSerializedRef.current) return;
      lastSerializedRef.current = serialized;
      skipUrlReconcileRef.current = true;
      await navigate({
        to: route.to,
        ...(route.to === "/stations/$slug" ? { params: { slug: route.slug } } : {}),
        search: appUrlStateToNavigateSearch(
          search,
        ) as unknown as AppUrlState,
        replace: options.mode !== "push",
      });
    },
    [navigate, route],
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
      serializeAppUrlSearch(searchPayloadForNavigate(snapshot, true)),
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