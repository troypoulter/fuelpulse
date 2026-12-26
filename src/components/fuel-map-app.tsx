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
import { directionsUrl } from "@/lib/directions";
import {
  formatDistance,
  formatPrice,
  formatSavings,
  formatTankCost,
} from "@/lib/format";
import {
  readPrefs,
  toggleFavourite,
  writePrefs,
  type FuelPrefs,
} from "@/lib/prefs";
import {
  filterSnapshotStations,
  median,
  snapshotStationToSearchResult,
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
  const [prefs, setPrefs] = useState<FuelPrefs>({
    fuelType: "E10",
    tankSize: 50,
    theme: "system",
    recentSuburbs: [],
    favourites: [],
  });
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
  const [sortBy] = useState(initialSearch?.sortBy ?? "price");
  const [view, setView] = useState<"map" | "list" | "favourites">("map");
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
  const dragStartY = useRef<number | null>(null);
  const dragStartHeight = useRef<number>(0);
  const dragHeightRef = useRef<number | null>(null);
  const viewportTimer = useRef<number | null>(null);
  const snapshotsRef = useRef(snapshots);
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
      viewportTimer.current = window.setTimeout(() => {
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
      }, VIEWPORT_DEBOUNCE_MS);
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
    });
  }, [snapshots, lat, lng, radius, fuelType, sortBy, view, prefs.favourites, bounds]);

  const prices = stations
    .map((station) => station.prices.find((price) => price.fuelType === fuelType)?.price)
    .filter((price): price is number => price !== undefined);
  const lowestPrice = prices.length ? Math.min(...prices) : Infinity;
  const nearbyAverage = prices.length
    ? prices.reduce((sum, price) => sum + price, 0) / prices.length
    : Infinity;
  const nearbyMedian = median(prices);
  const cheapest = stations.find(
    (station) =>
      station.prices.find((price) => price.fuelType === fuelType)?.price === lowestPrice,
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
      .flatMap((station) => {
        const price = station.prices[fuelType];
        if (price === undefined) return [];
        return [{ ...snapshotStationToSearchResult(station, origin), price }];
      });
  }, [snapshots, lat, lng, fuelType, view, prefs.favourites]);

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

  const openList = (next: "list" | "favourites") => {
    setView((current) => (current === next ? "map" : next));
    setSheet("half");
    setSelectedId(null);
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
            favourite={prefs.favourites.includes(selectedStation.id)}
            onToggleFavourite={() => setPrefs(toggleFavourite(selectedStation.id))}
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
                  <BrandLogo brand={cheapest.brand} name={cheapest.name} size={22} />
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
                    {formatPrice(
                      cheapest.prices.find((price) => price.fuelType === fuelType)?.price ?? 0,
                    )}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatSavings(
                      tankSavings(
                        cheapest.prices.find((price) => price.fuelType === fuelType)?.price ?? 0,
                        nearbyAverage,
                        tankSize,
                      ),
                    )}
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

            {sheet !== "peek" ? (
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-2">
                {stations.map((station) => (
                  <StationCard
                    key={station.id}
                    station={station}
                    primaryFuelType={fuelType}
                    lowestPrice={lowestPrice}
                    nearbyAverage={nearbyAverage}
                    tankSize={tankSize}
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
  favourite,
  onToggleFavourite,
  onClose,
}: {
  station: StationWithPricesAndDistance;
  fuelType: string;
  tankSize: number;
  nearbyMedian: number;
  favourite: boolean;
  onToggleFavourite: () => void;
  onClose: () => void;
}) {
  const price = station.prices.find((entry) => entry.fuelType === fuelType)?.price;
  if (price === undefined) return null;
  const savings = tankSavings(price, nearbyMedian, tankSize);

  return (
    <div
      data-testid="station-sheet"
      className="flex min-h-0 flex-1 flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <BrandLogo brand={station.brand} name={station.name} size={28} />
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
