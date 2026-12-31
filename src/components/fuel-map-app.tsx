import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Bookmark,
  ChevronUp,
  List,
  LocateFixed,
  Map as MapIcon,
  MapPinned,
  Moon,
  Star,
  Sun,
  TrendingUp,
  X,
} from "lucide-react";
import { StationListSkeleton } from "@/src/components/station-list-skeleton";
import { SuburbSearch } from "@/src/components/suburb-search";
import { StationCard } from "@/src/components/station-card";
import { StationMapPanel } from "@/src/components/station-map-panel";
import { BrandLogo } from "@/src/components/brand-logo";
import { StationHours } from "@/src/components/station-hours";
import { PriceCycleSheet } from "@/src/components/phase2-panels";
import { MapFilterRow } from "@/src/components/map-filter-row";
import { PriceVerdictBadge } from "@/src/components/price-verdict";
import { FuelFreshnessBadge } from "@/src/components/fuel-freshness-badge";
import { directionsUrl } from "@/lib/directions";
import { brandLabel, formatStationAddress, formatStationName } from "@/lib/brands";
import {
  extraDetourKm,
  formatNearbyTankSavings,
  pickBestNearbySearchStation,
  stationFuelFreshness,
} from "@/lib/home-display";
import {
  formatLocalAverageChip,
  freshAwareNearbyNetPrices,
  summariseLocalFuelPrices,
} from "@/lib/local-price-context";
import { getFuelFreshness } from "@/lib/fuel-freshness";
import { formatDistance, formatPrice, formatTankCost } from "@/lib/format";
import { DEFAULT_PREFS, readPrefs, toggleFavourite, writePrefs, type FuelPrefs } from "@/lib/prefs";
import {
  filterSnapshotStations,
  snapshotStationToSearchResult,
  stationNetPrice,
  stationPumpPrice,
} from "@/lib/search-local";
import {
  afterFirstPaint,
  detectGeoState,
  formatFreshness,
  hydrateInitialSnapshot,
  loadInitialStateSnapshot,
  loadStateSnapshot,
  readCachedState,
  resolveInitialState,
  statesToLoadOnDemand,
  type CachedStateSnapshot,
} from "@/lib/snapshot-client";
import { stateFromLatLng, type AuState } from "@/lib/states";
import { applyTheme, cycleTheme, resolveTheme } from "@/lib/theme";
import { SYDNEY_SEARCH } from "@/lib/search-defaults";
import { boundsAroundPoint, boundsForPostcodeMatch, type GeoBounds } from "@/lib/postcodes";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import {
  DEFAULT_DISCOUNTS,
  discountsActive,
  formatDiscountBreakdown,
  netPriceForStation,
} from "@/lib/discounts";
import { octaneUpgradeHint } from "@/lib/octane";
import { TomorrowPricePill } from "@/src/components/tomorrow-price-pill";
import {
  DEFAULT_STATION_FILTERS,
  filtersActive,
  stationMatchesFilters,
} from "@/lib/station-filters";
import { classifyRegion, closestHistoryRegion } from "@/lib/regions";
import { ACTIVE_STATES } from "@/lib/states";
import { StationDataSource } from "@/src/components/station-data-source";
import { stationHoursStatus } from "@/lib/hours";
import type { DailyHistoryPoint } from "@/lib/history";
import {
  DEFAULT_HISTORY_DAYS,
  priceVerdict,
  summariseHistory,
  type PriceVerdict,
} from "@/lib/verdict";
import { PriceCycleChart } from "@/src/components/price-cycle-chart";
import { ShareLinkButton } from "@/src/components/share-link-button";
import {
  DEFAULT_APP_URL_STATE,
  filtersFromUrlState,
  resolveVisitorFuel,
  urlStateHasViewport,
  appUrlStateFromRuntime,
  serializeAppUrlSearch,
  type AppTab,
  type AppUrlState,
  appSearch,
  type MapFuelCode,
} from "@/lib/url-state";
import {
  useAppUrlNavigation,
  type AppRouteTarget,
  type RuntimeUrlSnapshot,
} from "@/src/hooks/use-app-url-sync";
import { shareUrlForPath } from "@/lib/app-url-router-search";
const MAP_FUEL_PILLS = ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"] as const;
const REVALIDATE_MS = 150_000;
const VIEWPORT_DEBOUNCE_MS = 120;
const SHEET_TITLE_ID = "fuel-map-sheet-title";
const DEFAULT_SEARCH_PAD = 0.06;

function focusSuburbSearchInput() {
  window.requestAnimationFrame(() => {
    document.querySelector<HTMLInputElement>('input[placeholder="Suburb or postcode"]')?.focus();
  });
}

function sheetFocusable(root: HTMLElement) {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((node) => !node.hasAttribute("disabled") && node.tabIndex !== -1);
}

type Bounds = {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
};

type SheetKind = "none" | "station";

function boundsEqual(left: Bounds | null, right: Bounds) {
  if (!left) return false;
  const close = (a: number, b: number) => Math.abs(a - b) < 0.000_05;
  return (
    close(left.minLat, right.minLat) &&
    close(left.maxLat, right.maxLat) &&
    close(left.minLng, right.minLng) &&
    close(left.maxLng, right.maxLng)
  );
}

function pathnameForRoute(route: AppRouteTarget): string {
  if (route.to === "/stations/$slug") return `/stations/${route.slug}`;
  return route.to;
}

export function FuelMapApp({
  urlState = DEFAULT_APP_URL_STATE,
  routeTarget = { to: "/" },
}: {
  urlState?: AppUrlState;
  routeTarget?: AppRouteTarget;
}) {
  const { commit, seedSerialized, skipUrlReconcileRef } = useAppUrlNavigation(routeTarget);
  const viewportFromUrl = urlStateHasViewport(urlState);
  const [prefs, setPrefs] = useState<FuelPrefs>(DEFAULT_PREFS);
  const [lat, setLat] = useState(urlState.lat ?? SYDNEY_SEARCH.lat);
  const [lng, setLng] = useState(urlState.lng ?? SYDNEY_SEARCH.long);
  const [location, setLocation] = useState(urlState.q ?? "Sydney NSW 2000");
  const [fuelType, setFuelType] = useState(urlState.fuel);
  const [tankSize, setTankSize] = useState(urlState.tank);
  const [radius] = useState(8);
  const [sortBy, setSortBy] = useState(urlState.sort);
  const [tab, setTab] = useState<AppTab>(urlState.tab);
  const [trendsRange, setTrendsRange] = useState<30 | 90>(urlState.range);
  const mapZoomRef = useRef(urlState.z ?? 13);
  const [mapZoom, setMapZoom] = useState(urlState.z ?? 13);
  const [peekOpen, setPeekOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetKind>("none");
  const [renderedSheet, setRenderedSheet] = useState<SheetKind>("none");
  const [sheetEntered, setSheetEntered] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [snapshots, setSnapshots] = useState<CachedStateSnapshot[]>([]);
  const [activeState, setActiveState] = useState<AuState>("NSW");
  const [mapBootZoom] = useState(() => urlState.z ?? 13);
  const [urlDrivenZoom, setUrlDrivenZoom] = useState<number | null>(urlState.z ?? null);
  const [bounds, setBounds] = useState<Bounds | null>(() => {
    const startLat = urlState.lat ?? SYDNEY_SEARCH.lat;
    const startLng = urlState.lng ?? SYDNEY_SEARCH.long;
    return boundsAroundPoint(startLat, startLng, 0.06);
  });
  const [fitBounds, setFitBounds] = useState<GeoBounds | null>(null);
  const [fitKey, setFitKey] = useState(0);
  const [freshness, setFreshness] = useState("Checking prices");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [themeToggleHydrated, setThemeToggleHydrated] = useState(false);
  const [geoHint, setGeoHint] = useState<string | null>(null);
  const [snapshotError, setSnapshotError] = useState(false);
  const [snapshotRetryKey, setSnapshotRetryKey] = useState(0);
  const [searchPad, setSearchPad] = useState(DEFAULT_SEARCH_PAD);
  const [viewLat, setViewLat] = useState(urlState.lat ?? SYDNEY_SEARCH.lat);
  const [viewLng, setViewLng] = useState(urlState.lng ?? SYDNEY_SEARCH.long);
  const [regionOverride, setRegionOverride] = useState<string | null>(urlState.area ?? null);
  const [historySeries, setHistorySeries] = useState<DailyHistoryPoint[]>([]);
  const [historyLabel, setHistoryLabel] = useState("Greater Sydney");
  const [historyRegionKeys, setHistoryRegionKeys] = useState<string[] | null>(null);
  const viewportTimer = useRef<number | null>(null);
  const trendsTimer = useRef<number | null>(null);
  const snapshotsRef = useRef(snapshots);
  const snapshotLoadsRef = useRef<Set<AuState>>(new Set());
  const viewportPendingRef = useRef<{
    lat: number;
    lng: number;
    zoom: number;
    bounds: Bounds;
  } | null>(null);
  const pendingSearchRef = useRef<{ lat: number; lng: number } | null>(null);
  const searchBoundsLockRef = useRef(false);
  const sheetPanelRef = useRef<HTMLElement | null>(null);
  const sheetDragRef = useRef<{ startY: number; lastY: number } | null>(null);
  const chromeRef = useRef<HTMLDivElement | null>(null);
  const bottomChromeRef = useRef<HTMLDivElement | null>(null);
  const sheetCloseRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const pendingStationFromUrlRef = useRef<number | undefined>(urlState.station);
  const tabRef = useRef(tab);
  const sheetRef = useRef(sheet);
  useEffect(() => {
    tabRef.current = tab;
    sheetRef.current = sheet;
  }, [tab, sheet]);
  const skipGeoFromUrlRef = useRef(viewportFromUrl);
  useEffect(() => {
    snapshotsRef.current = snapshots;
  }, [snapshots]);

  const stationIdForUrl = useCallback((): number | null => {
    if (sheet !== "none" && selectedId != null) return selectedId;
    if (pendingStationFromUrlRef.current != null) {
      return pendingStationFromUrlRef.current;
    }
    if (urlState.station != null && routeTarget.to === "/stations/$slug") {
      return urlState.station;
    }
    return null;
  }, [routeTarget.to, selectedId, sheet, urlState.station]);

  const buildUrlSnapshot = useCallback((): RuntimeUrlSnapshot => {
    return {
      tab,
      fuelType,
      stationId: stationIdForUrl(),
      lat: viewLat,
      lng: viewLng,
      zoom: mapZoomRef.current,
      location,
      filters: prefs.filters,
      truePrice: discountsActive(prefs.discounts),
      tankSize,
      consumption: prefs.consumption,
      sortBy,
      area: regionOverride,
      range: trendsRange,
    };
  }, [
    stationIdForUrl,
    tab,
    fuelType,
    viewLat,
    viewLng,
    location,
    prefs.filters,
    prefs.discounts,
    prefs.consumption,
    tankSize,
    sortBy,
    regionOverride,
    trendsRange,
  ]);

  useLayoutEffect(() => {
    const stored = readPrefs();
    const urlSearch =
      typeof window !== "undefined"
        ? (Object.fromEntries(new URLSearchParams(window.location.search)) as Record<
            string,
            unknown
          >)
        : {};
    const resolvedFuel = resolveVisitorFuel(urlSearch, stored.fuelType);
    const urlFilters = filtersFromUrlState(urlState);
    const hasUrlFilters = urlFilters.brands.length > 0 || urlFilters.openNow || urlFilters.only24h;
    const mergedPrefs: FuelPrefs = {
      ...stored,
      fuelType: resolvedFuel,
      tankSize: urlState.tank,
      consumption: urlState.eff,
      sortBy: urlState.sort,
      filters: hasUrlFilters ? urlFilters : stored.filters,
      discounts: urlState.truePrice ? { ...stored.discounts, enabled: true } : stored.discounts,
    };
    if (!urlState.truePrice && stored.discounts.enabled) {
      mergedPrefs.discounts = stored.discounts;
    }
    writePrefs({
      fuelType: mergedPrefs.fuelType,
      tankSize: mergedPrefs.tankSize,
      consumption: mergedPrefs.consumption,
      sortBy: mergedPrefs.sortBy,
      filters: mergedPrefs.filters,
      discounts: mergedPrefs.discounts,
    });
    setPrefs(mergedPrefs);
    setFuelType(resolvedFuel);
    if (!viewportFromUrl) {
      if (stored.lastLat != null) {
        setLat(stored.lastLat);
        setViewLat(stored.lastLat);
      }
      if (stored.lastLng != null) {
        setLng(stored.lastLng);
        setViewLng(stored.lastLng);
      }
      if (stored.lastSuburb) setLocation(stored.lastSuburb);
    }
    if (!hasUrlFilters && stored.filters) {
      setPrefs((current) => ({ ...current, filters: stored.filters }));
    }
    const nextTheme = resolveTheme(stored.theme ?? "system");
    applyTheme(stored.theme ?? "system");
    setTheme(nextTheme);
    const originLat = urlState.lat ?? stored.lastLat ?? SYDNEY_SEARCH.lat;
    const originLng = urlState.lng ?? stored.lastLng ?? SYDNEY_SEARCH.long;
    const cached = hydrateInitialSnapshot(stateFromLatLng(originLat, originLng));
    if (cached) {
      setSnapshots([cached]);
      setActiveState(cached.state);
      setFreshness(formatFreshness(cached.updatedAt, cached.lastCheckedAt));
    } else {
      setActiveState(resolveInitialState(stateFromLatLng(originLat, originLng)));
    }
    if (viewportFromUrl && urlState.lat != null && urlState.lng != null) {
      const cameraBounds = boundsAroundPoint(urlState.lat, urlState.lng, DEFAULT_SEARCH_PAD);
      setBounds(cameraBounds);
      setFitBounds(cameraBounds);
      setFitKey((current) => current + 1);
    }
    seedSerialized({
      tab: urlState.tab,
      fuelType: resolvedFuel,
      stationId: urlState.station ?? null,
      lat: urlState.lat ?? originLat,
      lng: urlState.lng ?? originLng,
      zoom: urlState.z ?? 13,
      location: urlState.q ?? stored.lastSuburb ?? "Sydney NSW 2000",
      filters: mergedPrefs.filters,
      truePrice: urlState.truePrice,
      tankSize: urlState.tank,
      consumption: urlState.eff,
      sortBy: urlState.sort,
      area: urlState.area ?? null,
      range: urlState.range,
    });
    // Hydrate from the initial URL once; device prefs fill only missing pieces.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    applyTheme(prefs.theme ?? "system");
    setTheme(resolveTheme(prefs.theme ?? "system"));
  }, [prefs.theme]);

  useEffect(() => {
    setThemeToggleHydrated(true);
  }, []);

  const viewportRegion = useMemo(
    () => classifyRegion(viewLat, viewLng, stateFromLatLng(viewLat, viewLng)),
    [viewLat, viewLng],
  );
  const historyRegion = useMemo(() => {
    if (regionOverride) {
      if (!historyRegionKeys || historyRegionKeys.includes(regionOverride)) {
        return regionOverride;
      }
    }
    if (historyRegionKeys?.length) {
      return closestHistoryRegion(viewLat, viewLng, historyRegionKeys)?.key ?? viewportRegion.key;
    }
    return viewportRegion.key;
  }, [historyRegionKeys, regionOverride, viewLat, viewLng, viewportRegion.key]);
  const regionKey = historyRegion;

  useEffect(() => {
    if (!historyRegionKeys?.length || !regionOverride) return;
    if (!historyRegionKeys.includes(regionOverride)) {
      setRegionOverride(null);
    }
  }, [historyRegionKeys, regionOverride]);

  const persistLocation = useCallback(
    (
      nextLat: number,
      nextLng: number,
      nextLocation?: string,
      nextState?: AuState,
      areaBounds?: GeoBounds,
    ) => {
      setLat(nextLat);
      setLng(nextLng);
      setViewLat(nextLat);
      setViewLng(nextLng);
      setRegionOverride(null);
      if (nextLocation) setLocation(nextLocation);
      setGeoHint(null);
      setSearchPad(DEFAULT_SEARCH_PAD);
      const state = nextState ?? stateFromLatLng(nextLat, nextLng);
      const filterBounds = areaBounds ?? boundsAroundPoint(nextLat, nextLng);
      const cameraBounds = boundsAroundPoint(nextLat, nextLng, DEFAULT_SEARCH_PAD);
      pendingSearchRef.current = { lat: nextLat, lng: nextLng };
      searchBoundsLockRef.current = true;
      setActiveState(state);
      setBounds(filterBounds);
      setFitBounds(cameraBounds);
      setFitKey((current) => current + 1);
      const next = writePrefs({
        lastLat: nextLat,
        lastLng: nextLng,
        lastSuburb: nextLocation,
        lastState: state,
        fuelType,
        tankSize,
      });
      setPrefs(next);
    },
    [fuelType, tankSize],
  );

  const mergeSnapshot = useCallback((snapshot: CachedStateSnapshot) => {
    setSnapshots((current) => {
      const existing = current.find((row) => row.state === snapshot.state);
      if (
        existing &&
        existing.etag === snapshot.etag &&
        existing.lastCheckedAt === snapshot.lastCheckedAt
      ) {
        return current;
      }
      const others = current.filter((row) => row.state !== snapshot.state);
      return [...others, snapshot];
    });
    setFreshness(formatFreshness(snapshot.updatedAt, snapshot.lastCheckedAt));
  }, []);

  const revalidateActive = useCallback(
    async (force = false) => {
      const snapshot = await loadStateSnapshot(activeState, { force });
      mergeSnapshot(snapshot);
    },
    [activeState, mergeSnapshot],
  );

  const ensureViewportSnapshots = useCallback(
    (bounds: Bounds, lat: number, lng: number) => {
      const loaded = new Set(snapshotsRef.current.map((snapshot) => snapshot.state));
      const states = statesToLoadOnDemand({ loaded, bounds, lat, lng });
      for (const state of states) {
        if (snapshotLoadsRef.current.has(state)) continue;
        snapshotLoadsRef.current.add(state);
        void loadStateSnapshot(state)
          .then((snapshot) => {
            mergeSnapshot(snapshot);
          })
          .catch(() => undefined)
          .finally(() => {
            snapshotLoadsRef.current.delete(state);
          });
      }
    },
    [mergeSnapshot],
  );

  useEffect(() => {
    if (tab !== "saved") return;
    const loaded = new Set(snapshotsRef.current.map((snapshot) => snapshot.state));
    for (const state of ACTIVE_STATES) {
      if (loaded.has(state) || snapshotLoadsRef.current.has(state)) continue;
      snapshotLoadsRef.current.add(state);
      void loadStateSnapshot(state)
        .then((snapshot) => {
          mergeSnapshot(snapshot);
        })
        .catch(() => undefined)
        .finally(() => {
          snapshotLoadsRef.current.delete(state);
        });
    }
  }, [mergeSnapshot, tab]);

  const handleMoveEnd = useCallback(
    (next: { lat: number; lng: number; zoom: number; bounds: Bounds }) => {
      mapZoomRef.current = next.zoom;
      const pendingSearch = pendingSearchRef.current;
      if (pendingSearch) {
        const nearSearch =
          Math.abs(next.lat - pendingSearch.lat) < 0.08 &&
          Math.abs(next.lng - pendingSearch.lng) < 0.08;
        if (!nearSearch) return;
        pendingSearchRef.current = null;
      }
      viewportPendingRef.current = next;
      ensureViewportSnapshots(next.bounds, next.lat, next.lng);

      if (viewportTimer.current != null) {
        window.clearTimeout(viewportTimer.current);
      }
      viewportTimer.current = window.setTimeout(() => {
        const pending = viewportPendingRef.current;
        if (!pending) return;
        setViewLat(pending.lat);
        setViewLng(pending.lng);
        setMapZoom(pending.zoom);
        if (!searchBoundsLockRef.current) {
          setBounds((current) => (boundsEqual(current, pending.bounds) ? current : pending.bounds));
        }
      }, VIEWPORT_DEBOUNCE_MS);
    },
    [ensureViewportSnapshots],
  );

  useEffect(() => {
    return () => {
      if (viewportTimer.current != null) window.clearTimeout(viewportTimer.current);
      if (trendsTimer.current != null) window.clearTimeout(trendsTimer.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      const geoFallback = stateFromLatLng(lat, lng);
      const hadStoredState = Boolean(readPrefs().lastState);
      const initial = await loadInitialStateSnapshot(geoFallback, (snapshot) => {
        if (!cancelled) mergeSnapshot(snapshot);
      });
      if (cancelled) return;
      mergeSnapshot(initial);
      setActiveState(initial.state);
      writePrefs({ lastState: initial.state });

      afterFirstPaint(() => {
        if (cancelled) return;
        if (hadStoredState || skipGeoFromUrlRef.current) return;
        void detectGeoState().then((geoState) => {
          if (cancelled || !geoState || geoState === initial.state) return;
          void loadStateSnapshot(geoState)
            .then((snapshot) => {
              if (!cancelled) mergeSnapshot(snapshot);
            })
            .catch(() => undefined);
        });
      });
    };

    void boot()
      .then(() => {
        if (!cancelled) setSnapshotError(false);
      })
      .catch(() => {
        if (!cancelled) {
          setSnapshotError(true);
          setFreshness("Prices unavailable");
        }
      });
    return () => {
      cancelled = true;
    };
    // Boot once: last stored state first, then background-load the rest.
    // snapshotRetryKey re-runs the same boot after a cold-start failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergeSnapshot, snapshotRetryKey]);

  useEffect(() => {
    const onOnline = () => {
      if (snapshotsRef.current.length === 0) {
        setSnapshotRetryKey((current) => current + 1);
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void revalidateActive();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void revalidateActive();
      }
    }, REVALIDATE_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [revalidateActive]);

  useEffect(() => {
    const needed = stateFromLatLng(lat, lng);
    setActiveState((current) => (current === needed ? current : needed));
    const cached = readCachedState(needed);
    if (cached) mergeSnapshot(cached);
    else
      void loadStateSnapshot(needed)
        .then(mergeSnapshot)
        .catch(() => undefined);
  }, [lat, lng, mergeSnapshot]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSheet("none");
        setPeekOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/trends?fuelType=${encodeURIComponent(fuelType)}&regions=1`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { regions?: Array<{ key: string }> } | null) => {
        if (cancelled || !payload?.regions) return;
        setHistoryRegionKeys(payload.regions.map((region) => region.key));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [fuelType]);

  useEffect(() => {
    if (trendsTimer.current != null) window.clearTimeout(trendsTimer.current);
    if (historyRegionKeys == null) return;
    let cancelled = false;
    const run = () => {
      const params = new URLSearchParams({
        fuelType,
        days: String(trendsRange),
        region: regionKey,
        lat: String(viewLat),
        lng: String(viewLng),
      });
      void fetch(`/api/trends?${params.toString()}`)
        .then((response) => (response.ok ? response.json() : null))
        .then((payload: { series?: DailyHistoryPoint[]; regionLabel?: string } | null) => {
          if (cancelled || !payload) return;
          const nextSeries = payload.series ?? [];
          setHistorySeries((current) =>
            current.length === nextSeries.length && current.at(-1)?.date === nextSeries.at(-1)?.date
              ? current
              : nextSeries,
          );
          if (payload.regionLabel) {
            setHistoryLabel((current) =>
              current === payload.regionLabel ? current : payload.regionLabel!,
            );
          }
        })
        .catch(() => undefined);
    };
    trendsTimer.current = window.setTimeout(run, VIEWPORT_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      if (trendsTimer.current != null) window.clearTimeout(trendsTimer.current);
    };
  }, [fuelType, historyRegionKeys, regionKey, trendsRange, viewLat, viewLng]);

  const snapshotById = useMemo(() => {
    const map = new Map<number, CachedStateSnapshot["stations"][number]>();
    for (const snapshot of snapshots) {
      for (const station of snapshot.stations) map.set(station.id, station);
    }
    return map;
  }, [snapshots]);

  const urlStateRevision = useRef<string | null>(null);
  useEffect(() => {
    if (skipUrlReconcileRef.current) {
      skipUrlReconcileRef.current = false;
      return;
    }
    const incoming = serializeAppUrlSearch(urlState);
    const revision = JSON.stringify(incoming);
    if (urlStateRevision.current === revision) return;
    const local = serializeAppUrlSearch(appUrlStateFromRuntime(buildUrlSnapshot()));
    if (revision === JSON.stringify(local)) {
      urlStateRevision.current = revision;
      return;
    }
    urlStateRevision.current = revision;

    setTab(urlState.tab);
    setFuelType(urlState.fuel);
    setTankSize(urlState.tank);
    setSortBy(urlState.sort);
    setTrendsRange(urlState.range);
    setRegionOverride(urlState.area ?? null);
    if (urlStateHasViewport(urlState)) {
      setLat(urlState.lat!);
      setLng(urlState.lng!);
      setViewLat(urlState.lat!);
      setViewLng(urlState.lng!);
    }
    if (urlState.q) setLocation(urlState.q);
    if (urlState.z != null) {
      mapZoomRef.current = urlState.z;
      setMapZoom(urlState.z);
      setUrlDrivenZoom(urlState.z);
    }
    const nextFilters = filtersFromUrlState(urlState);
    setPrefs((current) =>
      writePrefs({
        ...current,
        filters: nextFilters,
        fuelType: urlState.fuel,
        tankSize: urlState.tank,
        consumption: urlState.eff,
        sortBy: urlState.sort,
        discounts: urlState.truePrice ? { ...current.discounts, enabled: true } : current.discounts,
      }),
    );
    if (urlState.station != null && tabRef.current === "map") {
      pendingStationFromUrlRef.current = urlState.station;
    } else {
      pendingStationFromUrlRef.current = undefined;
      if (urlState.station == null && sheetRef.current === "station") {
        setSheet("none");
      }
    }
    // Reconcile only when the router search changes, not when local tab/sheet drifts.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildUrlSnapshot reads runtime state
  }, [urlState]);

  useEffect(() => {
    if (tab !== "map") return;
    const pending = pendingStationFromUrlRef.current;
    if (pending == null) return;
    if (!snapshotById.has(pending)) return;
    setSelectedId(pending);
    setSheet("station");
    pendingStationFromUrlRef.current = undefined;
  }, [snapshotById, tab]);

  const prevTabForUrlRef = useRef<AppTab>(tab);
  const prevStationForUrlRef = useRef<number | null>(urlState.station ?? null);
  const prevLocationForUrlRef = useRef(location);

  useEffect(() => {
    const snapshot = buildUrlSnapshot();
    let mode: "replace" | "push" = "replace";
    let includeViewport = false;
    if (snapshot.stationId != null && snapshot.stationId !== prevStationForUrlRef.current) {
      mode = "push";
      includeViewport = true;
    } else if (snapshot.stationId === null && prevStationForUrlRef.current != null) {
      mode = "replace";
      includeViewport = true;
    } else if (snapshot.tab !== prevTabForUrlRef.current) {
      mode = "push";
    } else if (snapshot.location !== prevLocationForUrlRef.current) {
      includeViewport = true;
    }
    prevStationForUrlRef.current = snapshot.stationId;
    prevTabForUrlRef.current = snapshot.tab;
    prevLocationForUrlRef.current = snapshot.location;
    void commit(snapshot, { mode, includeViewport });
  }, [
    buildUrlSnapshot,
    commit,
    tab,
    fuelType,
    sheet,
    selectedId,
    location,
    prefs.filters,
    prefs.discounts,
    prefs.consumption,
    tankSize,
    sortBy,
    regionOverride,
    trendsRange,
    viewLat,
    viewLng,
    mapZoom,
  ]);

  const truePriceOn = discountsActive(prefs.discounts);
  const historyStats = useMemo(() => summariseHistory(historySeries), [historySeries]);

  const verdictFor = useCallback(
    (price: number | undefined): PriceVerdict | null => {
      if (price === undefined || !historyStats) return null;
      return priceVerdict({
        price,
        stats: historyStats,
        regionLabel: historyLabel,
        days: DEFAULT_HISTORY_DAYS,
        series: historySeries,
        fuelType,
      });
    },
    [fuelType, historySeries, historyStats, historyLabel],
  );

  const stationListOrigin = useMemo(
    () => ({
      lat: bounds ? viewLat : lat,
      lng: bounds ? viewLng : lng,
    }),
    [bounds, viewLat, viewLng, lat, lng],
  );

  const stations = useMemo(() => {
    if (!bounds) return [];
    return filterSnapshotStations(snapshots, {
      lat: stationListOrigin.lat,
      lng: stationListOrigin.lng,
      radiusKm: Math.max(radius, 12),
      fuelType,
      sortBy,
      favouriteIds: prefs.favourites,
      bounds,
      discounts: prefs.discounts,
      stationFilters: prefs.filters,
      tankSize,
      consumption: prefs.consumption,
    });
  }, [
    snapshots,
    stationListOrigin.lat,
    stationListOrigin.lng,
    radius,
    fuelType,
    sortBy,
    prefs.favourites,
    prefs.discounts,
    prefs.filters,
    prefs.consumption,
    tankSize,
    bounds,
  ]);

  const prices = useMemo(
    () => freshAwareNearbyNetPrices(stations, fuelType, prefs.discounts),
    [stations, fuelType, prefs.discounts],
  );
  const nearbyAverage = prices.length
    ? prices.reduce((sum, price) => sum + price, 0) / prices.length
    : Infinity;
  const localFuelStats = useMemo(() => summariseLocalFuelPrices(prices), [prices]);
  const trendsCheapestStations = useMemo(() => {
    return stations
      .map((station) => {
        const shownPrice = stationNetPrice(station, fuelType, prefs.discounts);
        if (shownPrice === undefined) return null;
        return { ...station, shownPrice };
      })
      .filter((station): station is NonNullable<typeof station> => station !== null)
      .sort((left, right) => left.shownPrice - right.shownPrice)
      .slice(0, 5);
  }, [stations, fuelType, prefs.discounts]);
  const closestDistanceKm = stations.reduce(
    (closest, station) => Math.min(closest, station.distance),
    Infinity,
  );
  const cheapest = pickBestNearbySearchStation(stations, fuelType, prefs.discounts);
  const lowestPrice = cheapest
    ? (stationNetPrice(cheapest, fuelType, prefs.discounts) ?? Infinity)
    : Infinity;
  const cheapestFreshness = cheapest ? stationFuelFreshness(cheapest, fuelType) : null;
  const cheapestName = cheapest ? formatStationName(cheapest.name) : "";
  const cheapestSavings =
    cheapest && Number.isFinite(nearbyAverage)
      ? formatNearbyTankSavings({
          stationPriceCents: stationNetPrice(cheapest, fuelType, prefs.discounts) ?? 0,
          areaAverageCents: nearbyAverage,
          extraDistanceKm: extraDetourKm(cheapest.distance, closestDistanceKm),
          tankLitres: tankSize,
          litresPer100Km: prefs.consumption,
        })
      : null;

  const selectedStation = useMemo(() => {
    if (selectedId == null) return null;
    const snapshot = snapshotById.get(selectedId);
    if (snapshot) {
      return snapshotStationToSearchResult(snapshot, stationListOrigin);
    }
    return stations.find((station) => station.id === selectedId) ?? null;
  }, [selectedId, snapshotById, stationListOrigin, stations]);

  const favouriteStations = useMemo(() => {
    const origin = { lat, lng };
    const favouriteIds = new Set(prefs.favourites);
    return snapshots
      .flatMap((snapshot) => snapshot.stations)
      .filter((station) => favouriteIds.has(station.id))
      .flatMap((station) => {
        const pump = station.prices[fuelType];
        if (pump === undefined) return [];
        return [snapshotStationToSearchResult(station, origin)];
      })
      .sort((left, right) => {
        const priceA = stationNetPrice(left, fuelType, prefs.discounts) ?? Infinity;
        const priceB = stationNetPrice(right, fuelType, prefs.discounts) ?? Infinity;
        return priceA - priceB;
      });
  }, [snapshots, lat, lng, fuelType, prefs.favourites, prefs.discounts]);

  const savedListContext = useMemo(() => {
    const savedPrices = freshAwareNearbyNetPrices(favouriteStations, fuelType, prefs.discounts);
    const closestDistanceKm = favouriteStations.reduce(
      (closest, station) => Math.min(closest, station.distance),
      Infinity,
    );
    const nearbyAverage = savedPrices.length
      ? savedPrices.reduce((sum, price) => sum + price, 0) / savedPrices.length
      : Infinity;
    const savedCheapest = pickBestNearbySearchStation(favouriteStations, fuelType, prefs.discounts);
    return {
      closestDistanceKm,
      nearbyAverage,
      savedCheapest,
    };
  }, [favouriteStations, fuelType, prefs.discounts]);

  const mapStations = useMemo(() => {
    const origin = { lat, lng };
    return snapshots
      .flatMap((snapshot) => snapshot.stations)
      .flatMap((station) => {
        const pump = station.prices[fuelType];
        if (pump === undefined) return [];
        const result = snapshotStationToSearchResult(station, origin);
        if (!stationMatchesFilters(result, prefs.filters)) return [];
        const price = truePriceOn
          ? netPriceForStation(pump, prefs.discounts, station.brand, station.name).net
          : pump;
        const hours = stationHoursStatus({
          openingHours: result.openingHours,
          is24Hours: result.is24Hours,
          state: result.state,
        });
        return [
          {
            ...result,
            price,
            freshnessTier: getFuelFreshness(station.updated[fuelType]).tier,
            hoursOpen: hours ? hours.open : null,
          },
        ];
      });
  }, [snapshots, lat, lng, fuelType, prefs.discounts, prefs.filters, truePriceOn]);

  const locate = () => {
    if (!navigator.geolocation) {
      setGeoHint("Location is unavailable on this device. Search a suburb to find nearby prices.");
      focusSuburbSearchInput();
      return;
    }
    let settled = false;
    const finishHint = (message: string, options?: { focusSearch?: boolean }) => {
      if (settled) return;
      settled = true;
      setGeoHint(message);
      if (options?.focusSearch) focusSuburbSearchInput();
    };
    const timer = window.setTimeout(() => {
      finishHint("Could not read your location. Search a suburb to find nearby prices.");
    }, 8500);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        setGeoHint(null);
        persistLocation(position.coords.latitude, position.coords.longitude, "Near you");
      },
      (error) => {
        window.clearTimeout(timer);
        const denied = error.code === error.PERMISSION_DENIED;
        finishHint(
          denied
            ? "Location access was denied. Search a suburb to find nearby prices."
            : "Could not read your location. Search a suburb to find nearby prices.",
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  };

  const retrySnapshotLoad = () => {
    setSnapshotError(false);
    setFreshness("Checking prices");
    setSnapshotRetryKey((current) => current + 1);
  };

  const zoomOutToFindStations = () => {
    const nextPad = Math.min(searchPad * 2.2, 0.45);
    setSearchPad(nextPad);
    searchBoundsLockRef.current = false;
    const nextBounds = boundsAroundPoint(viewLat, viewLng, nextPad);
    setBounds(nextBounds);
    setFitBounds(nextBounds);
    setFitKey((current) => current + 1);
  };

  const clearStationFilters = () => {
    setPrefs(
      writePrefs({
        filters: DEFAULT_STATION_FILTERS,
        discounts: { ...DEFAULT_DISCOUNTS },
      }),
    );
  };

  const switchFuel = () => {
    const index = MAP_FUEL_PILLS.findIndex((code) => code === fuelType);
    const next =
      MAP_FUEL_PILLS[(index + 1 + MAP_FUEL_PILLS.length) % MAP_FUEL_PILLS.length] ?? "U91";
    setFuelType(next);
    setPrefs(writePrefs({ fuelType: next }));
  };

  const closeSheet = () => {
    const snapshot = { ...buildUrlSnapshot(), stationId: null };
    prevStationForUrlRef.current = null;
    setSheet("none");
    setSelectedId(null);
    void commit(snapshot, { mode: "replace", includeViewport: true });
  };

  const resolveShareUrl = useCallback(async () => {
    const snapshot = buildUrlSnapshot();
    await commit(snapshot, { mode: "replace", includeViewport: true });
    return shareUrlForPath(
      pathnameForRoute(routeTarget),
      serializeAppUrlSearch(appUrlStateFromRuntime(snapshot)),
    );
  }, [buildUrlSnapshot, commit, routeTarget]);

  const cheapestNet = cheapest ? (stationNetPrice(cheapest, fuelType, prefs.discounts) ?? 0) : 0;
  const cheapestVerdict = verdictFor(cheapest ? cheapestNet : undefined);
  useEffect(() => {
    if (sheet !== "none") {
      setRenderedSheet(sheet);
      const frame = window.requestAnimationFrame(() => setSheetEntered(true));
      return () => window.cancelAnimationFrame(frame);
    }
    setSheetEntered(false);
    const timer = window.setTimeout(() => {
      setRenderedSheet("none");
      setSelectedId(null);
    }, 340);
    return () => window.clearTimeout(timer);
  }, [sheet]);

  useEffect(() => {
    if (sheet !== "none") {
      restoreFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const frame = window.requestAnimationFrame(() => {
        sheetCloseRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(frame);
    }
    const restore = restoreFocusRef.current;
    restoreFocusRef.current = null;
    restore?.focus();
  }, [sheet]);

  useEffect(() => {
    if (renderedSheet === "none") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !sheetPanelRef.current) return;
      const focusable = sheetFocusable(sheetPanelRef.current);
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [renderedSheet]);

  useLayoutEffect(() => {
    const node = chromeRef.current;
    if (!node) return;
    const applyChromeInset = () => {
      const bottom = node.getBoundingClientRect().bottom;
      document.documentElement.style.setProperty("--fuel-chrome-bottom", `${bottom}px`);
    };
    applyChromeInset();
    const observer = new ResizeObserver(applyChromeInset);
    observer.observe(node);
    window.addEventListener("resize", applyChromeInset);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", applyChromeInset);
      document.documentElement.style.removeProperty("--fuel-chrome-bottom");
    };
  }, [geoHint, renderedSheet, sheet, tab]);

  useLayoutEffect(() => {
    const node = bottomChromeRef.current;
    if (!node) return;
    const applyBottomInset = () => {
      const height = Math.max(0, window.innerHeight - node.getBoundingClientRect().top);
      document.documentElement.style.setProperty("--fuel-bottom-chrome", `${height}px`);
    };
    applyBottomInset();
    const observer = new ResizeObserver(applyBottomInset);
    observer.observe(node);
    window.addEventListener("resize", applyBottomInset);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", applyBottomInset);
      document.documentElement.style.removeProperty("--fuel-bottom-chrome");
    };
  }, [peekOpen, renderedSheet, tab, cheapest?.id, snapshotError]);

  return (
    <div className="fixed inset-0 h-dvh w-full overflow-hidden overscroll-none bg-background text-foreground">
      <StationMapPanel
        stations={mapStations}
        origin={{ lat, lng }}
        lowestPrice={lowestPrice}
        selectedId={selectedId}
        cheapestId={cheapest?.id ?? null}
        onSelect={(id) => {
          setSelectedId(id);
          setSheet("station");
        }}
        panCameraOnSelect={tab === "map"}
        stationSheetOpen={sheet !== "none"}
        onMapBackgroundClick={() => {
          if (sheet !== "none") closeSheet();
        }}
        onMoveEnd={handleMoveEnd}
        onUserMoveStart={() => {
          searchBoundsLockRef.current = false;
        }}
        className="absolute inset-0 h-full rounded-none"
        initialZoom={mapBootZoom}
        urlZoom={urlDrivenZoom}
        dark={theme === "dark"}
        fitBounds={fitBounds}
        fitKey={fitKey}
      />

      <div
        ref={chromeRef}
        data-testid="top-chrome"
        className="pointer-events-none absolute inset-x-0 top-0 z-55 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        <div className="pointer-events-auto mx-auto flex max-w-3xl flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-1 md:flex">
              <Link
                to="/"
                search={appSearch()}
                className="inline-flex h-11 items-center rounded-full border border-border bg-card/95 px-3 text-sm font-medium"
              >
                FuelPulse
              </Link>
              <Link
                to="/attributions"
                className="inline-flex h-11 items-center rounded-full border border-border bg-card/95 px-2.5 text-[11px] font-medium text-muted-foreground"
              >
                Sources
              </Link>
            </div>
            <div className="fuel-search-pill flex min-w-0 flex-1 items-center gap-1 rounded-full border border-border bg-card/95 px-1.5">
              <SuburbSearch
                variant="embedded"
                defaultValue={location === "Near you" ? "" : location}
                onSelect={(match) =>
                  persistLocation(
                    match.lat,
                    match.lng,
                    match.label,
                    match.state as AuState,
                    boundsForPostcodeMatch(match),
                  )
                }
              />
              <button
                type="button"
                className="mr-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground"
                onClick={locate}
                aria-label="Use my location"
              >
                <LocateFixed className="h-4 w-4" />
              </button>
            </div>
            {truePriceOn ? (
              <span
                data-testid="true-price-indicator"
                className="inline-flex h-11 items-center rounded-full border border-border bg-card/95 px-3 text-xs font-medium"
              >
                True Price
              </span>
            ) : null}
            <button
              type="button"
              className="fuel-focus-ring inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card/95"
              onClick={() => {
                const next = cycleTheme();
                setPrefs(readPrefs());
                setTheme(resolveTheme(next));
              }}
              aria-label="Toggle colour theme"
              suppressHydrationWarning
            >
              {!themeToggleHydrated ? (
                <span className="block h-4 w-4" aria-hidden="true" />
              ) : theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>

          {geoHint ? (
            <p
              data-testid="geo-hint"
              role="status"
              className="rounded-2xl border border-border bg-card/95 px-3 py-2 text-xs text-muted-foreground"
            >
              {geoHint}
            </p>
          ) : null}
          {tab !== "trends" ? (
            <MapFilterRow
              fuelType={fuelType}
              filters={prefs.filters}
              discounts={prefs.discounts}
              onFuelTypeChange={(code) => {
                const fuel = MAP_FUEL_PILLS.includes(code as MapFuelCode)
                  ? (code as MapFuelCode)
                  : fuelType;
                setFuelType(fuel);
                setPrefs(writePrefs({ fuelType: fuel }));
              }}
              onFiltersChange={(filters) => setPrefs(writePrefs({ filters }))}
              onDiscountsChange={(discounts) => setPrefs(writePrefs({ discounts }))}
            />
          ) : null}
        </div>
      </div>

      {tab !== "map" && sheet === "none" ? (
        <div
          data-testid={`${tab}-tab-panel`}
          className="absolute inset-x-0 z-40 overflow-hidden bg-background"
          style={{
            top: "var(--fuel-chrome-bottom, 7.5rem)",
            bottom: "var(--fuel-bottom-chrome, 4.5rem)",
          }}
        >
          {tab === "list" ? (
            <div
              data-testid="station-list-panel"
              className="flex h-full min-h-0 flex-col overflow-hidden px-3 pt-2"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-medium">Stations in view</h2>
                <div className="flex gap-1">
                  {(
                    [
                      ["price", "Price"],
                      ["distance", "Near"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      data-testid={`sort-${value}`}
                      className={cn(
                        "fuel-focus-ring inline-flex min-h-11 items-center rounded-full border px-2.5 font-mono text-[11px] font-semibold",
                        sortBy === value
                          ? "border-foreground bg-foreground text-background"
                          : "border-border",
                      )}
                      onClick={() => {
                        setSortBy(value);
                        setPrefs(writePrefs({ sortBy: value }));
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pb-3 touch-pan-y">
                {stations.length === 0 && snapshots.length === 0 && !snapshotError ? (
                  <StationListSkeleton />
                ) : null}
                {stations.length === 0 && (snapshots.length > 0 || snapshotError) ? (
                  <div
                    data-testid="list-empty-state"
                    className="rounded-2xl border border-border px-3 py-4"
                  >
                    <p className="text-sm font-medium">
                      {snapshotError && snapshots.length === 0
                        ? "Couldn’t load prices"
                        : "No stations in view"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {snapshotError && snapshots.length === 0
                        ? "Reconnect and try again to load nearby prices."
                        : "Zoom out, clear filters, or switch fuel to find nearby prices."}
                    </p>
                    <div className="mt-3 flex flex-col gap-2">
                      {snapshotError && snapshots.length === 0 ? (
                        <button
                          type="button"
                          className="inline-flex h-11 items-center justify-center rounded-full border border-border bg-background px-4 text-sm font-medium"
                          onClick={retrySnapshotLoad}
                        >
                          Try again
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            data-testid="list-zoom-out"
                            className="inline-flex h-11 items-center justify-center rounded-full border border-border bg-background px-4 text-sm font-medium"
                            onClick={zoomOutToFindStations}
                          >
                            Zoom out to find nearby stations
                          </button>
                          {filtersActive(prefs.filters) || truePriceOn ? (
                            <button
                              type="button"
                              data-testid="list-clear-filters"
                              className="inline-flex h-11 items-center justify-center rounded-full border border-border bg-background px-4 text-sm font-medium"
                              onClick={clearStationFilters}
                            >
                              Clear filters
                            </button>
                          ) : null}
                          <button
                            type="button"
                            data-testid="list-switch-fuel"
                            className="inline-flex h-11 items-center justify-center rounded-full border border-border bg-background px-4 text-sm font-medium"
                            onClick={switchFuel}
                          >
                            Switch fuel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : null}
                {stations.map((station) => (
                  <StationCard
                    key={station.id}
                    station={station}
                    primaryFuelType={fuelType}
                    cheapestNearbyId={cheapest?.id ?? null}
                    nearbyAverage={nearbyAverage}
                    closestDistanceKm={closestDistanceKm}
                    litresPer100Km={prefs.consumption}
                    tankSize={tankSize}
                    displayPrice={stationNetPrice(station, fuelType, prefs.discounts)}
                    pumpPrice={stationPumpPrice(station, fuelType)}
                    tomorrowPrice={snapshotById.get(station.id)?.tomorrow?.[fuelType]}
                    showTomorrowPrice={station.state === "WA"}
                    verdict={verdictFor(stationNetPrice(station, fuelType, prefs.discounts))}
                    selected={station.id === selectedId}
                    favourite={prefs.favourites.includes(station.id)}
                    onSelect={(id) => {
                      setSelectedId(id);
                      setSheet("station");
                    }}
                    onToggleFavourite={(id) => setPrefs(toggleFavourite(id))}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {tab === "trends" ? (
            <div className="flex h-full min-h-0 flex-col">
              <PriceCycleSheet
                key={`${regionKey}-${fuelType}-${trendsRange}`}
                lat={viewLat}
                lng={viewLng}
                fuelType={fuelType}
                regionKey={regionKey}
                tankSize={tankSize}
                cheapestStations={trendsCheapestStations}
                layout="page"
                initialDays={trendsRange}
                areaPinned={regionOverride != null}
                onDaysChange={setTrendsRange}
                onFuelTypeChange={(next) => {
                  const fuel = MAP_FUEL_PILLS.includes(next as MapFuelCode)
                    ? (next as MapFuelCode)
                    : fuelType;
                  setFuelType(fuel);
                  setPrefs(writePrefs({ fuelType: fuel }));
                }}
                onSelectStation={(stationId) => {
                  pendingStationFromUrlRef.current = undefined;
                  setTab("map");
                  setSelectedId(stationId);
                  setSheet("station");
                }}
                onRegionChange={setRegionOverride}
                onClose={() => setTab("map")}
              />
            </div>
          ) : null}

          {tab === "saved" ? (
            <div
              data-testid="saved-panel"
              className="flex h-full min-h-0 flex-col overflow-hidden px-3 pt-2"
            >
              <h2 className="mb-2 text-sm font-medium">Saved stations</h2>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pb-3 touch-pan-y">
                {prefs.favourites.length === 0 ? (
                  <div
                    data-testid="saved-empty-state"
                    className="rounded-2xl border border-border px-3 py-4"
                  >
                    <p className="text-sm font-medium">No saved stations yet</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Star a station from the map, list, or station sheet to keep its live price
                      here. Favourites stay on this device.
                    </p>
                  </div>
                ) : favouriteStations.length === 0 ? (
                  <p className="px-1 py-3 text-sm text-muted-foreground">
                    Loading saved station prices…
                  </p>
                ) : (
                  favouriteStations.map((station) => (
                    <StationCard
                      key={station.id}
                      station={station}
                      primaryFuelType={fuelType}
                      cheapestNearbyId={savedListContext.savedCheapest?.id ?? null}
                      nearbyAverage={savedListContext.nearbyAverage}
                      closestDistanceKm={savedListContext.closestDistanceKm}
                      litresPer100Km={prefs.consumption}
                      tankSize={tankSize}
                      displayPrice={stationNetPrice(station, fuelType, prefs.discounts)}
                      pumpPrice={stationPumpPrice(station, fuelType)}
                      tomorrowPrice={snapshotById.get(station.id)?.tomorrow?.[fuelType]}
                      showTomorrowPrice={station.state === "WA"}
                      verdict={verdictFor(stationNetPrice(station, fuelType, prefs.discounts))}
                      selected={station.id === selectedId}
                      favourite
                      onSelect={(id) => {
                        const saved = favouriteStations.find((row) => row.id === id);
                        if (saved) {
                          persistLocation(
                            saved.latitude,
                            saved.longitude,
                            formatStationName(saved.name),
                          );
                        }
                        setTab("map");
                        setSelectedId(id);
                        setSheet("station");
                      }}
                      onToggleFavourite={(id) => setPrefs(toggleFavourite(id))}
                    />
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div
        ref={bottomChromeRef}
        data-testid="bottom-chrome"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-75"
      >
        {tab === "map" && renderedSheet === "none" ? (
          <div className="pointer-events-none px-3 pb-2">
            <div
              data-testid="cycle-bottom-bar"
              className="pointer-events-auto mx-auto max-w-3xl rounded-2xl border border-border bg-background px-2 py-1.5 shadow-[0_-8px_32px_rgba(0,0,0,0.14)]"
            >
              {snapshotError && snapshots.length === 0 ? (
                <div data-testid="snapshot-error" className="rounded-xl px-1.5 py-1">
                  <p className="text-sm font-medium">Couldn’t load prices</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Check your connection, then try again.
                  </p>
                  <button
                    type="button"
                    data-testid="snapshot-retry"
                    className="mt-2 inline-flex h-11 items-center rounded-full border border-border bg-background px-4 text-sm font-medium"
                    onClick={retrySnapshotLoad}
                  >
                    Try again
                  </button>
                </div>
              ) : cheapest ? (
                <div>
                  <div className="flex min-w-0 items-stretch gap-1">
                    <button
                      type="button"
                      data-testid="cheapest-nearby"
                      aria-label={`Cheapest nearby: ${cheapestName}`}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-1 py-0.5 text-left"
                      onClick={() => {
                        setSelectedId(cheapest.id);
                        setSheet("station");
                      }}
                    >
                      <BrandLogo
                        brand={cheapest.brand}
                        name={cheapest.name}
                        size={28}
                        className="shrink-0"
                      />
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <p className="flex min-w-0 items-center gap-0 text-[11px] font-medium uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                          <span className="shrink-0 whitespace-nowrap">Cheapest nearby</span>
                          <span
                            data-testid="cheapest-fuel-type"
                            className="min-w-0 truncate font-mono normal-case tracking-normal"
                          >
                            {" · "}
                            {fuelType}
                          </span>
                        </p>
                        <p className="truncate text-sm font-medium">{cheapestName}</p>
                        {cheapestFreshness ? (
                          <span className="sr-only">
                            <FuelFreshnessBadge freshness={cheapestFreshness} />
                          </span>
                        ) : null}
                      </div>
                    </button>
                    <div className="flex shrink-0 flex-col items-end justify-center gap-0.5 py-0.5 pr-0.5">
                      <PriceVerdictBadge
                        verdict={cheapestVerdict}
                        compact
                        testId="cheapest-verdict"
                      />
                      <p
                        data-testid="cheapest-nearby-price"
                        className="font-mono text-lg font-semibold leading-none tabular-nums"
                      >
                        {formatPrice(cheapestNet)}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="cheapest-peek-toggle"
                      aria-expanded={peekOpen}
                      aria-label={peekOpen ? "Hide price history peek" : "Show price history peek"}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground"
                      onClick={() => setPeekOpen((open) => !open)}
                    >
                      <ChevronUp
                        className={cn("h-4 w-4 transition-transform", peekOpen && "rotate-180")}
                      />
                    </button>
                  </div>
                  {peekOpen ? (
                    <div
                      data-testid="cheapest-peek-panel"
                      className="border-t border-border bg-background px-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2"
                    >
                      {cheapestSavings ? (
                        <p
                          data-testid="cheapest-savings"
                          className="truncate text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                        >
                          {cheapestSavings}
                        </p>
                      ) : null}
                      {cheapestFreshness ? (
                        <div className="mt-1">
                          <FuelFreshnessBadge freshness={cheapestFreshness} />
                        </div>
                      ) : null}
                      {cheapest.state === "WA" ? (
                        <TomorrowPricePill
                          today={stationPumpPrice(cheapest, fuelType) ?? cheapestNet}
                          tomorrow={snapshotById.get(cheapest.id)?.tomorrow?.[fuelType]}
                          compact
                          omitUnchanged
                          testId="cheapest-tomorrow-price"
                        />
                      ) : null}
                      <div className="mt-1">
                        <button
                          type="button"
                          data-testid="open-cycle-bar"
                          className="mb-1 flex w-full items-center justify-between gap-2 rounded-xl text-left"
                          onClick={() => {
                            setTab("trends");
                          }}
                        >
                          <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                            {trendsRange}d cycle · {historyLabel}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {cheapestVerdict?.fillHint ?? "Open trends"}
                          </p>
                        </button>
                        {historySeries.length > 0 ? (
                          <div data-testid="cheapest-cycle-chart" className="price-cycle-swap">
                            <PriceCycleChart series={historySeries} days={trendsRange} compact />
                          </div>
                        ) : (
                          <div
                            data-testid="cheapest-cycle-chart"
                            className="h-[196px] w-full rounded-2xl border border-border/80 bg-muted/60"
                            aria-hidden
                          />
                        )}
                        <p className="mt-1 text-center text-[11px] text-muted-foreground">
                          {freshness}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="rounded-xl px-1.5 py-2 text-sm text-muted-foreground">
                  {snapshots.length === 0 || !bounds ? "Loading prices…" : "No stations in view"}
                </p>
              )}
            </div>
          </div>
        ) : null}

        {renderedSheet === "none" ? (
          <nav
            data-testid="bottom-tab-bar"
            aria-label="Primary"
            className="pointer-events-auto border-t border-border bg-card/95 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1"
          >
            <div className="mx-auto grid max-w-3xl grid-cols-4">
              {(
                [
                  ["map", "Map", MapIcon],
                  ["list", "List", List],
                  ["trends", "Trends", TrendingUp],
                  ["saved", "Saved", Bookmark],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={id === "trends" ? "open-trends" : `tab-${id}`}
                  aria-current={tab === id ? "page" : undefined}
                  className={cn(
                    "fuel-focus-ring inline-flex min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
                    tab === id ? "text-foreground" : "text-muted-foreground",
                  )}
                  onClick={() => {
                    setPeekOpen(false);
                    pendingStationFromUrlRef.current = undefined;
                    setSheet("none");
                    setSelectedId(null);
                    setTab(id);
                  }}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
          </nav>
        ) : null}
      </div>

      {renderedSheet !== "none" ? (
        <>
          <button
            type="button"
            aria-label="Dismiss panel"
            tabIndex={-1}
            data-testid="station-sheet-backdrop"
            className={cn(
              "fuel-sheet-backdrop fixed inset-x-0 top-0 z-78 bg-black/30",
              sheetEntered && "is-open",
            )}
            style={{ bottom: "var(--fuel-bottom-chrome, 4.5rem)" }}
            onClick={(event) => {
              const stack = document.elementsFromPoint(event.clientX, event.clientY);
              for (const node of stack) {
                if (!(node instanceof Element)) continue;
                const pill = node.closest(".fuel-price-pill");
                if (!pill) continue;
                const id = Number((pill as HTMLElement).dataset.stationId);
                if (!Number.isFinite(id)) continue;
                setSelectedId(id);
                setSheet("station");
                return;
              }
              closeSheet();
            }}
          />
          <section
            ref={sheetPanelRef}
            data-testid="app-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby={SHEET_TITLE_ID}
            className={cn(
              "fuel-sheet-panel fixed inset-x-0 bottom-0 z-80 mx-auto flex min-h-0 max-h-[82dvh] max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-border bg-background shadow-[0_-10px_40px_rgba(0,0,0,0.12)] md:bottom-4 md:right-4 md:left-auto md:w-[420px] md:rounded-2xl",
              sheetEntered && "is-open",
            )}
          >
            <div
              className="sticky top-0 z-20 shrink-0 bg-background px-3 pb-1 pt-2"
              onTouchStart={(event) => {
                if ((event.target as HTMLElement).closest("button")) return;
                const y = event.touches[0]?.clientY;
                if (y == null) return;
                sheetDragRef.current = { startY: y, lastY: y };
              }}
              onTouchMove={(event) => {
                const drag = sheetDragRef.current;
                const y = event.touches[0]?.clientY;
                if (!drag || y == null) return;
                drag.lastY = y;
              }}
              onTouchEnd={() => {
                const drag = sheetDragRef.current;
                sheetDragRef.current = null;
                if (drag && drag.lastY - drag.startY >= 72) closeSheet();
              }}
              onTouchCancel={() => {
                sheetDragRef.current = null;
              }}
            >
              <div className="flex justify-center md:hidden">
                <span className="h-0.5 w-8 rounded-full bg-border/80" aria-hidden="true" />
              </div>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1" />
                <h2 id={SHEET_TITLE_ID} className="sr-only">
                  Station details
                </h2>
                <button
                  ref={sheetCloseRef}
                  type="button"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground"
                  onClick={closeSheet}
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {renderedSheet === "station" && selectedStation ? (
              <StationSheet
                station={selectedStation}
                fuelType={fuelType}
                tankSize={tankSize}
                nearbyAverage={nearbyAverage}
                closestDistanceKm={closestDistanceKm}
                litresPer100Km={prefs.consumption}
                discounts={prefs.discounts}
                tomorrowPrice={snapshotById.get(selectedStation.id)?.tomorrow?.[fuelType]}
                favourite={prefs.favourites.includes(selectedStation.id)}
                verdict={verdictFor(stationNetPrice(selectedStation, fuelType, prefs.discounts))}
                localStats={localFuelStats}
                localAreaLabel={location.split(/\s+/)[0]}
                onSelectFuelType={(next) => {
                  const fuel = MAP_FUEL_PILLS.includes(next as MapFuelCode)
                    ? (next as MapFuelCode)
                    : fuelType;
                  setFuelType(fuel);
                  setPrefs(writePrefs({ fuelType: fuel }));
                }}
                onOpenTrends={() => {
                  closeSheet();
                  setTab("trends");
                }}
                onToggleFavourite={() => setPrefs(toggleFavourite(selectedStation.id))}
                resolveShareUrl={resolveShareUrl}
              />
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}

function StationSheet({
  station,
  fuelType,
  tankSize,
  nearbyAverage,
  closestDistanceKm,
  litresPer100Km,
  discounts,
  tomorrowPrice,
  favourite,
  verdict,
  localStats,
  localAreaLabel,
  onSelectFuelType,
  onOpenTrends,
  onToggleFavourite,
  resolveShareUrl,
}: {
  station: StationWithPricesAndDistance;
  fuelType: string;
  tankSize: number;
  nearbyAverage: number;
  closestDistanceKm: number;
  litresPer100Km: number;
  discounts: FuelPrefs["discounts"];
  tomorrowPrice?: number;
  favourite: boolean;
  verdict: PriceVerdict | null;
  localStats: ReturnType<typeof summariseLocalFuelPrices>;
  localAreaLabel?: string;
  onSelectFuelType: (fuelType: string) => void;
  onOpenTrends: () => void;
  onToggleFavourite: () => void;
  resolveShareUrl?: () => string | Promise<string>;
}) {
  const fuelOrder = ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"];
  const listedFuels = [...station.prices].sort((left, right) => {
    const leftIndex = fuelOrder.indexOf(left.fuelType);
    const rightIndex = fuelOrder.indexOf(right.fuelType);
    return (leftIndex === -1 ? 99 : leftIndex) - (rightIndex === -1 ? 99 : rightIndex);
  });
  const pump = station.prices.find((entry) => entry.fuelType === fuelType)?.price;
  const fuelUnavailable = pump === undefined;
  const priced =
    pump !== undefined ? netPriceForStation(pump, discounts, station.brand, station.name) : null;
  const price =
    pump !== undefined && priced ? (discountsActive(discounts) ? priced.net : pump) : null;
  const displayName = formatStationName(station.name);
  const displayBrand = brandLabel(station.brand, station.name);
  const freshness = stationFuelFreshness(station, fuelType);
  const savingsLabel =
    price != null
      ? formatNearbyTankSavings({
          stationPriceCents: price,
          areaAverageCents: nearbyAverage,
          extraDistanceKm: extraDetourKm(station.distance, closestDistanceKm),
          tankLitres: tankSize,
          litresPer100Km,
        })
      : null;
  const upgrade = fuelUnavailable ? null : octaneUpgradeHint(fuelType, station.prices);
  const breakdown = priced ? formatDiscountBreakdown(priced.discount) : null;
  const localAverageChip =
    price != null && localStats
      ? formatLocalAverageChip({
          stationPriceCents: price,
          stats: localStats,
          areaLabel: localAreaLabel,
        })
      : null;

  const fuelTileGrid = (
    <div data-testid="station-fuel-prices" className="mt-2 grid grid-cols-2 gap-1.5">
      {listedFuels.map((entry) => {
        const fuelFreshness = stationFuelFreshness(station, entry.fuelType);
        const selected = entry.fuelType === fuelType;
        return (
          <button
            key={entry.fuelType}
            type="button"
            data-testid={`station-fuel-tile-${entry.fuelType}`}
            className={cn(
              "flex min-h-11 flex-col items-start rounded-lg border px-2 py-1.5 text-left",
              selected
                ? "border-foreground bg-muted/40"
                : "border-border hover:border-muted-foreground/40",
            )}
            onClick={() => onSelectFuelType(entry.fuelType)}
          >
            <span className="text-xs font-medium">{entry.fuelType}</span>
            <span className="font-mono text-sm font-semibold tabular-nums">
              {formatPrice(entry.price)}
            </span>
            <div className="mt-0.5">
              <FuelFreshnessBadge freshness={fuelFreshness} />
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      data-testid="station-sheet"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background pt-0"
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 touch-pan-y">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <BrandLogo brand={station.brand} name={station.name} size={32} />
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                {displayBrand}
              </p>
              <h2 className="truncate text-base font-medium tracking-tight">{displayName}</h2>
              <p className="truncate text-xs text-muted-foreground">
                {formatStationAddress(station.address)} ·{" "}
                <span className="font-mono tabular-nums">{formatDistance(station.distance)}</span>
              </p>
              <StationHours
                openingHours={station.openingHours}
                is24Hours={station.is24Hours}
                state={station.state}
                defaultScheduleExpanded={false}
              />
              <StationDataSource state={station.state} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <ShareLinkButton
              testId="station-share-link"
              text={`${displayName} on FuelPulse`}
              className="h-9 border-0 px-2 text-xs"
              resolveShareUrl={resolveShareUrl}
            />
            <button
              type="button"
              className="relative z-10 inline-flex h-10 w-10 shrink-0 items-center justify-center"
              onClick={onToggleFavourite}
              aria-label="Toggle favourite"
            >
              <Star className={cn("h-5 w-5", favourite && "fill-foreground text-foreground")} />
            </button>
          </div>
        </div>
        {upgrade ? (
          <p data-testid="octane-upgrade" className="mt-1 text-[11px] text-muted-foreground">
            {upgrade} is the same price or cheaper
          </p>
        ) : null}
        {fuelUnavailable ? (
          <p data-testid="station-fuel-unavailable" className="mt-3 text-sm text-muted-foreground">
            No live <span className="font-mono">{fuelType}</span> price here. Pick another fuel:
          </p>
        ) : null}
        {!fuelUnavailable && price != null ? (
          <div className="mt-2 flex items-end justify-between gap-3">
            <div>
              <div
                data-testid="station-hero-price"
                className="font-mono text-3xl font-semibold tabular-nums leading-none"
              >
                {formatPrice(price)}
              </div>
              {price !== pump ? (
                <div
                  data-testid="true-price-breakdown"
                  className="text-[11px] text-muted-foreground"
                >
                  Pump {formatPrice(pump!)}
                  {breakdown ? ` − ${breakdown}` : ""}
                </div>
              ) : null}
            </div>
            <PriceVerdictBadge verdict={verdict} />
          </div>
        ) : null}
        {localAverageChip ? (
          <p
            data-testid="station-local-comparison"
            className={cn(
              "mt-2 inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-xs font-medium leading-snug",
              localAverageChip.tone === "below" &&
                "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
              localAverageChip.tone === "above" &&
                "bg-amber-500/14 text-amber-900 dark:text-amber-200",
              localAverageChip.tone === "inline" && "bg-muted text-muted-foreground",
            )}
          >
            {localAverageChip.label}
          </p>
        ) : null}
        {!fuelUnavailable ? (
          <button
            type="button"
            data-testid="station-open-trends"
            className="mt-2 inline-flex h-9 items-center text-xs font-medium text-muted-foreground underline-offset-2 hover:underline"
            onClick={onOpenTrends}
          >
            See 90d market trends →
          </button>
        ) : null}
        {!fuelUnavailable && price != null ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <FuelFreshnessBadge freshness={freshness} />
            <span className="text-[11px] text-muted-foreground">
              {formatTankCost(price, tankSize)} for {tankSize}L
            </span>
          </div>
        ) : null}
        {!fuelUnavailable && freshness.isStale && freshness.warning ? (
          <p
            data-testid="stale-price-hint"
            className="mt-0.5 text-[11px] text-amber-800 dark:text-amber-300"
          >
            {freshness.warning}
          </p>
        ) : null}
        {!fuelUnavailable && pump !== undefined && tomorrowPrice !== undefined ? (
          <TomorrowPricePill today={pump} tomorrow={tomorrowPrice} includeEffectiveCopy />
        ) : null}
        {fuelTileGrid}
        {savingsLabel ? (
          <p
            data-testid="tank-savings"
            className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
          >
            {savingsLabel}
          </p>
        ) : null}
      </div>
      <div
        data-testid="station-sheet-footer"
        className="shrink-0 border-t border-border bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2"
      >
        <div className="grid grid-cols-2 gap-2">
          <a
            href={directionsUrl(station.latitude, station.longitude, displayName)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center justify-center rounded-lg border border-border bg-background text-sm font-medium"
          >
            <MapPinned className="mr-1 h-4 w-4" />
            Directions
          </a>
          <Link
            to="/stations/$slug"
            params={{ slug: String(station.id) }}
            search={appSearch({
              station: station.id,
              lat: station.latitude,
              lng: station.longitude,
            })}
            className="inline-flex h-11 items-center justify-center rounded-lg bg-foreground text-sm font-medium text-background"
          >
            Station details
          </Link>
        </div>
      </div>
    </div>
  );
}
