import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Info,
  List,
  LocateFixed,
  MapPinned,
  Moon,
  RefreshCw,
  Star,
  Sun,
} from "lucide-react";
import { SuburbSearch } from "@/src/components/suburb-search";
import { StationCard } from "@/src/components/station-card";
import { StationMapPanel } from "@/src/components/station-map-panel";
import { BrandLogo } from "@/src/components/brand-logo";
import { StationHours } from "@/src/components/station-hours";
import {
  DiscountPanel,
  FilterPanel,
  SpotlightPanel,
  ToolChip,
  TrendsPanel,
} from "@/src/components/phase2-panels";
import { directionsUrl } from "@/lib/directions";
import {
  formatDistance,
  formatPrice,
  formatSavings,
  formatTankCost,
} from "@/lib/format";
import {
  DEFAULT_PREFS,
  readPrefs,
  setWatchTarget,
  toggleFavourite,
  writePrefs,
  type FuelPrefs,
} from "@/lib/prefs";
import {
  filterSnapshotStations,
  median,
  snapshotStationToSearchResult,
  stationNetPrice,
  stationPumpPrice,
  tankSavings,
} from "@/lib/search-local";
import {
  afterFirstPaint,
  detectGeoState,
  formatFreshness,
  hydrateInitialSnapshot,
  loadInitialStateSnapshot,
  loadStateSnapshot,
  prefetchRemainingActiveStates,
  readCachedState,
  resolveInitialState,
  type CachedStateSnapshot,
} from "@/lib/snapshot-client";
import { stateFromLatLng, statesOverlappingBounds, type AuState } from "@/lib/states";
import { applyTheme, cycleTheme, resolveTheme } from "@/lib/theme";
import { DEFAULT_SEARCH_FILTERS, SYDNEY_SEARCH } from "@/lib/search-defaults";
import {
  boundsAroundPoint,
  boundsForPostcodeMatch,
  type GeoBounds,
} from "@/lib/postcodes";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import {
  discountsActive,
  formatDiscountBreakdown,
  netPriceForStation,
} from "@/lib/discounts";
import { octaneUpgradeHint } from "@/lib/octane";
import { formatPriceAge } from "@/lib/price-age";
import { formatTomorrowDelta } from "@/lib/tomorrow";
import { filtersActive, stationMatchesFilters } from "@/lib/station-filters";
import { buildSpotlight } from "@/lib/spotlight";
import {
  evaluateWatchlistAlerts,
  hikeAlert,
  type PriceAlert,
} from "@/lib/alerts";
import type { CycleVerdict, HikeWatch } from "@/lib/cycle";

const MAP_FUEL_PILLS = ["E10", "U91", "P95", "P98", "DL", "PDL", "LPG"] as const;
const REVALIDATE_MS = 150_000;
const VIEWPORT_DEBOUNCE_MS = 120;

type Bounds = {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
};

type SheetSnap = "peek" | "half" | "full";
type AppView = "map" | "list" | "favourites" | "spotlight";
type Overlay = "filters" | "discounts" | "trends" | null;

const SHEET_HEIGHT: Record<SheetSnap, string> = {
  peek: "11.75rem",
  half: "52dvh",
  full: "86dvh",
};

function boundsEqual(left: Bounds | null, right: Bounds) {
  if (!left) return false;
  return (
    left.minLat === right.minLat &&
    left.maxLat === right.maxLat &&
    left.minLng === right.minLng &&
    left.maxLng === right.maxLng
  );
}

async function showBrowserAlert(alert: PriceAlert) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  try {
    if (Notification.permission === "default") {
      await Notification.requestPermission();
    }
    if (Notification.permission !== "granted") return;
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.showNotification(alert.title, {
        body: alert.body,
        tag: alert.id,
      });
      return;
    }
    new Notification(alert.title, { body: alert.body, tag: alert.id });
  } catch {
    // Unsupported or blocked notification surfaces still keep the in-app banner.
  }
}

export function FuelMapApp({
  initialSearch,
}: {
  initialSearch?: {
    lat?: number;
    long?: number;
    fuelType?: string;
    radius?: number;
    tankSize?: number;
    sortBy?: string;
    location?: string;
  };
}) {
  const [prefs, setPrefs] = useState<FuelPrefs>(DEFAULT_PREFS);
  const [lat, setLat] = useState(initialSearch?.lat ?? SYDNEY_SEARCH.lat);
  const [lng, setLng] = useState(initialSearch?.long ?? SYDNEY_SEARCH.long);
  const [location, setLocation] = useState(
    initialSearch?.location ?? "Sydney NSW 2000",
  );
  const [fuelType, setFuelType] = useState(
    initialSearch?.fuelType ?? DEFAULT_SEARCH_FILTERS.fuelType,
  );
  const [tankSize, setTankSize] = useState(initialSearch?.tankSize ?? 50);
  const [radius] = useState(initialSearch?.radius ?? 8);
  const [sortBy, setSortBy] = useState(initialSearch?.sortBy ?? "price");
  const [view, setView] = useState<AppView>("map");
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [sheet, setSheet] = useState<SheetSnap>("peek");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [snapshots, setSnapshots] = useState<CachedStateSnapshot[]>([]);
  const [activeState, setActiveState] = useState<AuState>("NSW");
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [fitBounds, setFitBounds] = useState<GeoBounds | null>(null);
  const [fitKey, setFitKey] = useState(0);
  const [freshness, setFreshness] = useState("Checking prices");
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const dragStartY = useRef<number | null>(null);
  const dragStartHeight = useRef<number>(0);
  const dragHeightRef = useRef<number | null>(null);
  const viewportTimer = useRef<number | null>(null);
  const snapshotsRef = useRef(snapshots);
  const seenAlerts = useRef(new Set<string>());
  const [dragHeight, setDragHeight] = useState<number | null>(null);

  useEffect(() => {
    snapshotsRef.current = snapshots;
  }, [snapshots]);

  useLayoutEffect(() => {
    const stored = readPrefs();
    setPrefs(stored);
    if (initialSearch?.lat == null) {
      if (stored.lastLat != null) setLat(stored.lastLat);
      if (stored.lastLng != null) setLng(stored.lastLng);
      if (stored.lastSuburb) setLocation(stored.lastSuburb);
    }
    if (!initialSearch?.fuelType && stored.fuelType) setFuelType(stored.fuelType);
    if (initialSearch?.tankSize == null && stored.tankSize) {
      setTankSize(stored.tankSize);
    }
    if (!initialSearch?.sortBy && stored.sortBy) setSortBy(stored.sortBy);
    const nextTheme = resolveTheme(stored.theme ?? "system");
    applyTheme(stored.theme ?? "system");
    setTheme(nextTheme);
    const cached = hydrateInitialSnapshot(
      stateFromLatLng(
        initialSearch?.lat ?? stored.lastLat ?? SYDNEY_SEARCH.lat,
        initialSearch?.long ?? stored.lastLng ?? SYDNEY_SEARCH.long,
      ),
    );
    if (cached) {
      setSnapshots([cached]);
      setActiveState(cached.state);
      setFreshness(formatFreshness(cached.updatedAt, cached.lastCheckedAt));
    } else {
      setActiveState(
        resolveInitialState(
          stateFromLatLng(
            initialSearch?.lat ?? stored.lastLat ?? SYDNEY_SEARCH.lat,
            initialSearch?.long ?? stored.lastLng ?? SYDNEY_SEARCH.long,
          ),
        ),
      );
    }
  }, [
    initialSearch?.lat,
    initialSearch?.long,
    initialSearch?.location,
    initialSearch?.fuelType,
    initialSearch?.tankSize,
    initialSearch?.sortBy,
  ]);

  useEffect(() => {
    applyTheme(prefs.theme ?? "system");
    setTheme(resolveTheme(prefs.theme ?? "system"));
  }, [prefs.theme]);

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
      if (nextLocation) setLocation(nextLocation);
      const state = nextState ?? stateFromLatLng(nextLat, nextLng);
      setActiveState(state);
      setFitBounds(areaBounds ?? boundsAroundPoint(nextLat, nextLng));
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

  const handleMoveEnd = useCallback(
    (next: { lat: number; lng: number; bounds: Bounds }) => {
      if (viewportTimer.current != null) {
        window.clearTimeout(viewportTimer.current);
      }
      const applyViewport = () => {
        setBounds((current) => (boundsEqual(current, next.bounds) ? current : next.bounds));
        const visibleStates = statesOverlappingBounds(next.bounds);
        const loaded = new Set(snapshotsRef.current.map((snapshot) => snapshot.state));
        for (const state of visibleStates) {
          if (loaded.has(state)) continue;
          void loadStateSnapshot(state)
            .then(mergeSnapshot)
            .catch(() => undefined);
        }
        const centreState = stateFromLatLng(next.lat, next.lng);
        setActiveState((current) => (current === centreState ? current : centreState));
      };
      viewportTimer.current = window.setTimeout(applyViewport, VIEWPORT_DEBOUNCE_MS);
      setBounds((current) => current ?? next.bounds);
    },
    [mergeSnapshot],
  );

  useEffect(() => {
    return () => {
      if (viewportTimer.current != null) window.clearTimeout(viewportTimer.current);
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
        void prefetchRemainingActiveStates(initial.state, (snapshot) => {
          if (!cancelled) mergeSnapshot(snapshot);
        });

        if (hadStoredState) return;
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

    void boot();
    return () => {
      cancelled = true;
    };
    // Boot once: last stored state first, then background-load the rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergeSnapshot]);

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
    if (needed !== activeState) {
      setActiveState(needed);
    }
    const cached = readCachedState(needed);
    if (cached) mergeSnapshot(cached);
    else void loadStateSnapshot(needed).then(mergeSnapshot).catch(() => undefined);
  }, [lat, lng, activeState, mergeSnapshot]);

  const snapshotById = useMemo(() => {
    const map = new Map<number, CachedStateSnapshot["stations"][number]>();
    for (const snapshot of snapshots) {
      for (const station of snapshot.stations) map.set(station.id, station);
    }
    return map;
  }, [snapshots]);

  const truePriceOn = discountsActive(prefs.discounts);

  const stations = useMemo(() => {
    if (!bounds) return [];
    return filterSnapshotStations(snapshots, {
      lat,
      lng,
      radiusKm: Math.max(radius, 12),
      fuelType,
      sortBy,
      favouritesOnly: view === "favourites",
      favouriteIds: prefs.favourites,
      bounds,
      discounts: prefs.discounts,
      stationFilters: prefs.filters,
      tankSize,
      consumption: prefs.consumption,
    });
  }, [
    snapshots,
    lat,
    lng,
    radius,
    fuelType,
    sortBy,
    view,
    prefs.favourites,
    prefs.discounts,
    prefs.filters,
    prefs.consumption,
    tankSize,
    bounds,
  ]);

  const prices = stations
    .map((station) => stationNetPrice(station, fuelType, prefs.discounts))
    .filter((price): price is number => price !== undefined);
  const lowestPrice = prices.length ? Math.min(...prices) : Infinity;
  const nearbyAverage = prices.length
    ? prices.reduce((sum, price) => sum + price, 0) / prices.length
    : Infinity;
  const nearbyMedian = median(prices);
  const cheapest = stations.find(
    (station) => stationNetPrice(station, fuelType, prefs.discounts) === lowestPrice,
  );
  const selectedStation =
    snapshots
      .flatMap((snapshot) =>
        filterSnapshotStations([snapshot], {
          lat,
          lng,
          radiusKm: 5000,
          fuelType,
          sortBy: "distance",
        }),
      )
      .find((station) => station.id === selectedId) ??
    stations.find((station) => station.id === selectedId) ??
    null;

  const mapStations = useMemo(() => {
    const origin = { lat, lng };
    const favouriteIds = new Set(prefs.favourites);
    return snapshots
      .flatMap((snapshot) => snapshot.stations)
      .filter((station) =>
        view === "favourites" ? favouriteIds.has(station.id) : true,
      )
      .filter((station) =>
        stationMatchesFilters(
          {
            brand: station.brand,
            name: station.name,
            openingHours: station.hours,
            is24Hours: station.h24 === 1,
            state: station.state,
          },
          prefs.filters,
        ),
      )
      .flatMap((station) => {
        const pump = station.prices[fuelType];
        if (pump === undefined) return [];
        const result = snapshotStationToSearchResult(station, origin);
        const price = truePriceOn
          ? netPriceForStation(pump, prefs.discounts, station.brand, station.name).net
          : pump;
        return [
          {
            ...result,
            price,
            upgrade: octaneUpgradeHint(fuelType, station.prices),
          },
        ];
      });
  }, [snapshots, lat, lng, fuelType, view, prefs.favourites, prefs.filters, prefs.discounts, truePriceOn]);

  const activeSnapshot = snapshots.find((snapshot) => snapshot.state === activeState) ?? snapshots[0] ?? null;
  const spotlight = useMemo(
    () => (activeSnapshot ? buildSpotlight(activeSnapshot, fuelType) : null),
    [activeSnapshot, fuelType],
  );

  useEffect(() => {
    const priced = snapshots.flatMap((snapshot) =>
      snapshot.stations.flatMap((station) => {
        const price = station.prices[fuelType];
        return price === undefined ? [] : [{ id: station.id, name: station.name, price }];
      }),
    );
    const nextAlerts = evaluateWatchlistAlerts({
      favourites: prefs.favourites,
      targets: prefs.watchTargets,
      stations: priced,
    });

    const apply = (hike?: HikeWatch, verdict?: CycleVerdict) => {
      const combined = [...nextAlerts];
      if (prefs.hikeWatchAlerts && hike?.detected) {
        combined.push(hikeAlert(activeState, hike.jumpedShare));
      } else if (prefs.hikeWatchAlerts && verdict?.id === "hike") {
        combined.push(hikeAlert(activeState, hike?.jumpedShare ?? 0));
      }
      setAlerts((current) =>
        current.length === combined.length &&
        current.every((alert, index) => alert.id === combined[index]?.id)
          ? current
          : combined,
      );
      for (const alert of combined) {
        if (seenAlerts.current.has(alert.id)) continue;
        seenAlerts.current.add(alert.id);
        void showBrowserAlert(alert);
      }
    };

    if (!prefs.hikeWatchAlerts) {
      apply();
      return;
    }

    let cancelled = false;
    void fetch(`/api/trends?state=${activeState}&fuelType=${fuelType}&days=30`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { hike?: HikeWatch; verdict?: CycleVerdict } | null) => {
        if (!cancelled) apply(payload?.hike, payload?.verdict);
      })
      .catch(() => {
        if (!cancelled) apply();
      });
    return () => {
      cancelled = true;
    };
  }, [
    snapshots,
    fuelType,
    prefs.favourites,
    prefs.watchTargets,
    prefs.hikeWatchAlerts,
    activeState,
  ]);

  const locate = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((position) => {
      persistLocation(
        position.coords.latitude,
        position.coords.longitude,
        "Near you",
      );
    });
  };

  const openList = (next: AppView) => {
    setView((current) => (current === next ? "map" : next));
    setSheet("half");
    setSelectedId(null);
    setOverlay(null);
  };

  const sheetHeightPx = () => {
    if (typeof window === "undefined") return 116;
    if (sheet === "peek") return 188;
    if (sheet === "half") return window.innerHeight * 0.52;
    return window.innerHeight * 0.86;
  };

  const snapFromHeight = (height: number) => {
    const viewport = window.innerHeight;
    const peek = 188;
    const half = viewport * 0.52;
    const full = viewport * 0.86;
    const snaps: Array<[SheetSnap, number]> = [
      ["peek", peek],
      ["half", half],
      ["full", full],
    ];
    const nearest = snaps.reduce((best, candidate) =>
      Math.abs(height - candidate[1]) < Math.abs(height - best[1]) ? candidate : best,
    )[0];
    setSheet(nearest);
    if (nearest === "peek") {
      setView("map");
      setSelectedId(null);
    }
  };

  const cheapestNet = cheapest
    ? stationNetPrice(cheapest, fuelType, prefs.discounts) ?? 0
    : 0;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-background text-foreground">
      <StationMapPanel
        stations={mapStations}
        origin={{ lat, lng }}
        lowestPrice={lowestPrice}
        selectedId={selectedId}
        onSelect={(id) => {
          setSelectedId(id);
          setSheet("half");
        }}
        onMoveEnd={handleMoveEnd}
        className="absolute inset-0 h-full rounded-none"
        initialZoom={13}
        dark={theme === "dark"}
        fitBounds={fitBounds}
        fitKey={fitKey}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto mx-auto flex max-w-3xl flex-col gap-2">
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="hidden h-11 items-center rounded-full border border-border bg-card/95 px-3 text-sm font-medium md:inline-flex"
            >
              Fuel Pulse
            </Link>
            <div className="flex min-w-0 flex-1 items-center gap-1 rounded-full border border-border bg-card/95 px-1.5">
              <SuburbSearch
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
                className="mr-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground"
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
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card/95"
              onClick={() => {
                const next = cycleTheme();
                setPrefs(readPrefs());
                setTheme(resolveTheme(next));
              }}
              aria-label="Toggle colour theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          {alerts[0] ? (
            <div
              data-testid="alert-banner"
              className="rounded-xl border border-border bg-card/95 px-3 py-2 text-xs"
            >
              <p className="font-medium">{alerts[0].title}</p>
              <p className="text-muted-foreground">{alerts[0].body}</p>
            </div>
          ) : null}

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none]">
            {MAP_FUEL_PILLS.map((code) => (
              <button
                key={code}
                type="button"
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 font-mono text-xs tabular-nums",
                  fuelType === code
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card/95 text-foreground",
                )}
                onClick={() => {
                  setFuelType(code);
                  setPrefs(writePrefs({ fuelType: code }));
                }}
              >
                {code}
              </button>
            ))}
            <ToolChip
              testId="open-filters"
              label="Filters"
              icon="filter"
              active={filtersActive(prefs.filters) || overlay === "filters"}
              onClick={() => setOverlay((current) => (current === "filters" ? null : "filters"))}
            />
            <ToolChip
              testId="open-discounts"
              label="True Price"
              icon="discount"
              active={truePriceOn || overlay === "discounts"}
              onClick={() => setOverlay((current) => (current === "discounts" ? null : "discounts"))}
            />
            <ToolChip
              testId="open-trends"
              label="Trends"
              icon="trends"
              active={overlay === "trends"}
              onClick={() => setOverlay((current) => (current === "trends" ? null : "trends"))}
            />
            <ToolChip
              testId="open-spotlight"
              label="Spotlight"
              icon="spotlight"
              active={view === "spotlight"}
              onClick={() => openList("spotlight")}
            />
            <button
              type="button"
              className={cn(
                "hidden shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium md:inline-flex md:items-center",
                view === "list"
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card/95",
              )}
              onClick={() => openList("list")}
            >
              <List className="mr-1 inline h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              className={cn(
                "hidden shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium md:inline-flex md:items-center",
                view === "favourites"
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card/95",
              )}
              onClick={() => openList("favourites")}
            >
              <Star className="mr-1 inline h-3.5 w-3.5" />
              Favourites
            </button>
          </div>

          {overlay === "filters" ? (
            <FilterPanel
              filters={prefs.filters}
              onChange={(filters) => setPrefs(writePrefs({ filters }))}
              onClose={() => setOverlay(null)}
            />
          ) : null}
          {overlay === "discounts" ? (
            <DiscountPanel
              discounts={prefs.discounts}
              tankSize={tankSize}
              consumption={prefs.consumption}
              onChange={(discounts) => setPrefs(writePrefs({ discounts }))}
              onCarChange={({ tankSize: nextTank, consumption }) => {
                setTankSize(nextTank);
                setPrefs(writePrefs({ tankSize: nextTank, consumption }));
              }}
              onClose={() => setOverlay(null)}
            />
          ) : null}
          {overlay === "trends" ? (
            <TrendsPanel
              state={activeState}
              fuelType={fuelType}
              onClose={() => setOverlay(null)}
            />
          ) : null}
        </div>
      </div>

      <div className="absolute left-3 z-20 flex items-center gap-2" style={{ bottom: `calc(${SHEET_HEIGHT[sheet]} + 0.75rem)` }}>
        <button
          type="button"
          className="rounded-full border border-border bg-card/95 px-3 py-1.5 text-xs text-muted-foreground"
          onClick={() => void revalidateActive(true)}
        >
          {freshness}
          <RefreshCw className="ml-1 inline h-3 w-3" />
        </button>
        <button
          type="button"
          className="rounded-full border border-border bg-card/95 p-1.5 text-muted-foreground"
          onClick={() => setCoverageOpen((open) => !open)}
          aria-label="Coverage information"
        >
          <Info className="h-4 w-4" />
        </button>
      </div>

      {coverageOpen ? (
        <div
          className="absolute left-3 z-30 max-w-xs rounded-xl border border-border bg-card p-3 text-sm"
          style={{ bottom: `calc(${SHEET_HEIGHT[sheet]} + 3.25rem)` }}
        >
          <p className="font-medium">Coverage</p>
          <p className="mt-1 text-muted-foreground">
            Live prices in NSW, ACT, TAS and WA. Victoria, Queensland, South
            Australia and the NT turn on when API tokens are configured.
          </p>
        </div>
      ) : null}

      <section
        className="fuel-sheet absolute inset-x-0 bottom-0 z-30 mx-auto flex max-w-3xl flex-col rounded-t-2xl border border-border bg-card md:right-4 md:left-auto md:w-[400px] md:rounded-2xl"
        style={{ height: dragHeight ?? SHEET_HEIGHT[sheet] }}
      >
        <button
          type="button"
          className="flex w-full flex-col items-center px-4 pb-2 pt-2"
          aria-label="Resize station sheet"
          onPointerDown={(event) => {
            dragStartY.current = event.clientY;
            dragStartHeight.current = sheetHeightPx();
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (dragStartY.current == null) return;
            const next = Math.min(
              window.innerHeight * 0.86,
              Math.max(96, dragStartHeight.current + (dragStartY.current - event.clientY)),
            );
            dragHeightRef.current = next;
            setDragHeight(next);
          }}
          onPointerUp={() => {
            if (dragStartY.current == null) return;
            snapFromHeight(dragHeightRef.current ?? dragStartHeight.current);
            dragStartY.current = null;
            dragHeightRef.current = null;
            setDragHeight(null);
          }}
          onPointerCancel={() => {
            dragStartY.current = null;
            dragHeightRef.current = null;
            setDragHeight(null);
          }}
        >
          <span className="h-1 w-10 rounded-full bg-border" />
        </button>

        {selectedStation ? (
          <StationSheet
            station={selectedStation}
            fuelType={fuelType}
            tankSize={tankSize}
            nearbyMedian={nearbyMedian}
            discounts={prefs.discounts}
            tomorrowPrice={snapshotById.get(selectedStation.id)?.tomorrow?.[fuelType]}
            favourite={prefs.favourites.includes(selectedStation.id)}
            watchTarget={prefs.watchTargets[String(selectedStation.id)]}
            onToggleFavourite={() => setPrefs(toggleFavourite(selectedStation.id))}
            onSetWatchTarget={(price) => setPrefs(setWatchTarget(selectedStation.id, price))}
            onClose={() => {
              setSelectedId(null);
              setSheet(view === "map" ? "peek" : "half");
            }}
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {cheapest ? (
              <button
                type="button"
                data-testid="cheapest-nearby"
                className="mb-2 flex items-center justify-between rounded-xl border border-border px-3 py-2 text-left"
                onClick={() => {
                  setSelectedId(cheapest.id);
                  setSheet("half");
                }}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <BrandLogo brand={cheapest.brand} name={cheapest.name} size={26} />
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                      Cheapest nearby
                    </p>
                    <p className="truncate text-sm font-medium">{cheapest.name}</p>
                    <StationHours
                      openingHours={cheapest.openingHours}
                      is24Hours={cheapest.is24Hours}
                      state={cheapest.state}
                      compact
                    />
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-mono text-lg font-semibold tabular-nums">
                    {formatPrice(cheapestNet)}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatSavings(tankSavings(cheapestNet, nearbyAverage, tankSize))}
                  </p>
                </div>
              </button>
            ) : (
              <p className="px-1 py-2 text-sm text-muted-foreground">
                {snapshots.length === 0 || !bounds ? "Loading prices…" : "No stations in view"}
              </p>
            )}

            <div className="mb-2 flex gap-2 md:hidden">
              <button
                type="button"
                className={cn(
                  "inline-flex h-10 flex-1 items-center justify-center rounded-full border text-sm font-medium",
                  view === "list"
                    ? "border-foreground bg-foreground text-background"
                    : "border-border",
                )}
                onClick={() => openList("list")}
              >
                <List className="mr-1 h-3.5 w-3.5" />
                List
              </button>
              <button
                type="button"
                className={cn(
                  "inline-flex h-10 flex-1 items-center justify-center rounded-full border text-sm font-medium",
                  view === "favourites"
                    ? "border-foreground bg-foreground text-background"
                    : "border-border",
                )}
                onClick={() => openList("favourites")}
              >
                <Star className="mr-1 h-3.5 w-3.5" />
                Favourites
              </button>
            </div>

            {sheet !== "peek" && view !== "spotlight" ? (
              <div className="mb-2 flex gap-1.5">
                {(
                  [
                    ["price", "Cheapest"],
                    ["distance", "Closest"],
                    ["best", "Best"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    data-testid={`sort-${value}`}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs",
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
            ) : null}

            {view === "favourites" && sheet !== "peek" ? (
              <label className="mb-2 flex items-center justify-between rounded-xl border border-border px-3 py-2 text-xs">
                <span>Hike Watch alerts</span>
                <input
                  data-testid="hike-watch-toggle"
                  type="checkbox"
                  checked={prefs.hikeWatchAlerts}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setPrefs(writePrefs({ hikeWatchAlerts: enabled }));
                    if (enabled && "Notification" in window && Notification.permission === "default") {
                      void Notification.requestPermission();
                    }
                  }}
                />
              </label>
            ) : null}

            {sheet !== "peek" && view === "spotlight" ? (
              <SpotlightPanel
                spotlight={spotlight}
                onSelect={(id) => {
                  setSelectedId(id);
                  setSheet("half");
                }}
                onClose={() => {
                  setView("map");
                  setSheet("peek");
                }}
              />
            ) : null}

            {sheet !== "peek" && view !== "spotlight" ? (
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-2">
                {stations.map((station) => (
                  <StationCard
                    key={station.id}
                    station={station}
                    primaryFuelType={fuelType}
                    lowestPrice={lowestPrice}
                    nearbyAverage={nearbyAverage}
                    tankSize={tankSize}
                    displayPrice={stationNetPrice(station, fuelType, prefs.discounts)}
                    pumpPrice={stationPumpPrice(station, fuelType)}
                    tomorrowPrice={snapshotById.get(station.id)?.tomorrow?.[fuelType]}
                    selected={station.id === selectedId}
                    favourite={prefs.favourites.includes(station.id)}
                    onSelect={(id) => {
                      setSelectedId(id);
                      setSheet("half");
                    }}
                    onToggleFavourite={(id) => setPrefs(toggleFavourite(id))}
                  />
                ))}
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}

function StationSheet({
  station,
  fuelType,
  tankSize,
  nearbyMedian,
  discounts,
  tomorrowPrice,
  favourite,
  watchTarget,
  onToggleFavourite,
  onSetWatchTarget,
  onClose,
}: {
  station: StationWithPricesAndDistance;
  fuelType: string;
  tankSize: number;
  nearbyMedian: number;
  discounts: FuelPrefs["discounts"];
  tomorrowPrice?: number;
  favourite: boolean;
  watchTarget?: number;
  onToggleFavourite: () => void;
  onSetWatchTarget: (price: number | null) => void;
  onClose: () => void;
}) {
  const pump = station.prices.find((entry) => entry.fuelType === fuelType)?.price;
  if (pump === undefined) return null;
  const priced = netPriceForStation(pump, discounts, station.brand, station.name);
  const price = discountsActive(discounts) ? priced.net : pump;
  const savings = tankSavings(price, nearbyMedian, tankSize);
  const upgrade = octaneUpgradeHint(fuelType, station.prices);
  const age = formatPriceAge(
    station.prices.find((entry) => entry.fuelType === fuelType)?.lastUpdatedUTC,
    station.state,
  );
  const breakdown = formatDiscountBreakdown(priced.discount);

  return (
    <div
      data-testid="station-sheet"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <BrandLogo brand={station.brand} name={station.name} size={36} />
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              {station.brand}
            </p>
            <h2 className="truncate text-lg font-medium tracking-tight">{station.name}</h2>
            <p className="truncate text-sm text-muted-foreground">{station.address}</p>
            <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
              {formatDistance(station.distance)}
            </p>
            <StationHours
              openingHours={station.openingHours}
              is24Hours={station.is24Hours}
              state={station.state}
            />
          </div>
        </div>
        <button type="button" onClick={onToggleFavourite} aria-label="Toggle favourite">
          <Star className={cn("h-5 w-5", favourite && "fill-foreground text-foreground")} />
        </button>
      </div>
      {upgrade ? (
        <p data-testid="octane-upgrade" className="mt-2 text-xs font-medium">
          {upgrade} is the same price or cheaper
        </p>
      ) : null}
      {station.priceDelayHours > 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {station.priceDelayHours}h delayed
        </p>
      ) : null}
      <div className="mt-4 flex items-end justify-between">
        <div>
          <div className="font-mono text-3xl font-semibold tabular-nums">
            {formatPrice(price)}
          </div>
          {price !== pump ? (
            <div data-testid="true-price-breakdown" className="text-xs text-muted-foreground">
              Pump {formatPrice(pump)}
              {breakdown ? ` − ${breakdown}` : ""}
            </div>
          ) : null}
          <div className="text-sm text-muted-foreground">
            {formatTankCost(price, tankSize)} for {tankSize}L
          </div>
        </div>
        <div className="text-right font-mono text-sm tabular-nums text-emerald-700 dark:text-emerald-400">
          {savings > 0
            ? `${formatSavings(savings)} vs median`
            : "Around median"}
        </div>
      </div>
      {age ? (
        <p data-testid="price-age" className="mt-2 text-xs text-muted-foreground">
          {age}
        </p>
      ) : null}
      {tomorrowPrice !== undefined ? (
        <p data-testid="tomorrow-price" className="mt-1 text-xs font-medium">
          {formatTomorrowDelta(pump, tomorrowPrice)}
        </p>
      ) : null}
      <label className="mt-3 block text-xs text-muted-foreground">
        Alert under
        <input
          data-testid="watch-target"
          className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 font-mono text-sm tabular-nums"
          inputMode="decimal"
          placeholder="175.0"
          defaultValue={watchTarget ?? ""}
          onBlur={(event) => {
            const value = Number(event.target.value);
            onSetWatchTarget(Number.isFinite(value) && value > 0 ? value : null);
          }}
        />
      </label>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <a
          href={directionsUrl(station.latitude, station.longitude, station.name)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 items-center justify-center rounded-lg border border-border text-sm font-medium"
        >
          <MapPinned className="mr-1 h-4 w-4" />
          Directions
        </a>
        <Link
          to="/stations/$slug"
          params={{ slug: String(station.id) }}
          className="inline-flex h-11 items-center justify-center rounded-lg bg-foreground text-sm font-medium text-background"
        >
          Price history
        </Link>
      </div>
      <button
        type="button"
        className="mt-3 w-full text-center text-xs text-muted-foreground"
        onClick={onClose}
      >
        Close
      </button>
    </div>
  );
}
