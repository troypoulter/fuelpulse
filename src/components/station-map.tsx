import { useCallback, useEffect, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { priceToneThresholds, toneFromThresholds } from "@/lib/search-local";
import { brandLogoSrc, formatStationName, resolveBrandId } from "@/lib/brands";
import { mapPinFreshnessClass } from "@/lib/home-display";
import type { FuelFreshnessTier } from "@/lib/fuel-freshness";
import { stationHoursStatus } from "@/lib/hours";
import {
  cameraCenterToRevealStation,
  effectiveMapPadding,
  mapCameraPadding,
  paddingProjectionOffset,
  sheetBottomInsetPx,
  mapPaddingEquals,
  pinPriority,
  pinZIndex,
  shouldAnimateMapPadding,
  shouldReloadMapStyle,
  stationPointNeedsReveal,
} from "@/lib/map-camera";
import {
  MAP_CLUSTER_MAX_ZOOM,
  MAP_PILL_ZOOM,
  mapMarkerPresentation,
  showDomPricePills,
  showVectorStationMarkers,
  type MapMarkerPresentation,
} from "@/lib/map-marker-zoom";
import { scheduleNeighborZoomTileWarmup } from "@/lib/map-tile-warmup";
import {
  pillScreenRect,
  resolvePillDisplayModes,
  type PillCollisionCandidate,
  type PillDisplayMode,
} from "@/lib/map-pill-collision";

setWorkerUrl(maplibreWorkerUrl);

const MAP_STYLE_LIGHT = "https://tiles.openfreemap.org/styles/liberty";
const MAP_STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
const PILL_FADE_MS = 180;
const MAX_DOM_MARKERS = 80;
const MAX_MAP_FEATURES = 900;
const TEST_PRESERVE_DRAW =
  typeof window !== "undefined" &&
  Boolean(
    (window as Window & { __FUEL_TEST_PRESERVE_DRAW?: boolean })
      .__FUEL_TEST_PRESERVE_DRAW,
  );
function currentMapPadding(
  container?: HTMLElement | null,
  stationSheetOpen?: boolean,
) {
  const width =
    container?.clientWidth ||
    (typeof window !== "undefined" ? window.innerWidth : 1024);
  const height =
    container?.clientHeight ||
    (typeof window !== "undefined" ? window.innerHeight : 800);
  return mapCameraPadding(
    { width, height },
    { stationSheetOpen },
  );
}

function applyMapPadding(
  map: MapLibreMap,
  stationSheetOpen?: boolean,
  options?: { animate?: boolean },
) {
  const container = map.getContainer();
  const next = effectiveMapPadding(
    currentMapPadding(container, stationSheetOpen),
    container,
    { stationSheetOpen },
  );
  const current = map.getPadding();
  if (mapPaddingEquals(current, next)) return;
  const bottomDelta = next.bottom - (current.bottom ?? 0);
  const animate =
    options?.animate !== false &&
    shouldAnimateMapPadding(container.clientWidth, bottomDelta);
  if (animate) {
    map.easeTo({ padding: next, duration: 320, essential: true });
    return;
  }
  map.setPadding(next);
}

function syncMapForStationSheet(
  map: MapLibreMap,
  options: {
    stationSheetOpen: boolean;
    station: { longitude: number; latitude: number } | null;
    panCameraOnSelect: boolean;
  },
) {
  const container = map.getContainer();
  const sheetLaidOut =
    !options.stationSheetOpen || sheetBottomInsetPx(container) > 0;
  const nextPadding = effectiveMapPadding(
    currentMapPadding(container, options.stationSheetOpen),
    container,
    { stationSheetOpen: options.stationSheetOpen },
  );
  const currentPadding = map.getPadding();
  const paddingChanged = !mapPaddingEquals(currentPadding, nextPadding);
  const bottomDelta = nextPadding.bottom - (currentPadding.bottom ?? 0);
  const animate =
    shouldAnimateMapPadding(container.clientWidth, bottomDelta) ||
    container.clientWidth < 768;

  let center: [number, number] | undefined;
  if (
    sheetLaidOut &&
    options.panCameraOnSelect &&
    options.stationSheetOpen &&
    options.station &&
    container.clientWidth < 768
  ) {
    const offset = paddingProjectionOffset(map.getPadding(), nextPadding);
    const needsReveal = stationPointNeedsReveal(
      (lngLat) => {
        const point = map.project(lngLat);
        return { x: point.x + offset.x, y: point.y + offset.y };
      },
      container,
      nextPadding,
      options.station.longitude,
      options.station.latitude,
    );
    const nextCenter = needsReveal
      ? cameraCenterToRevealStation(
          map,
          options.station.longitude,
          options.station.latitude,
          nextPadding,
        )
      : null;
    if (nextCenter) {
      center = [nextCenter.lng, nextCenter.lat];
    }
  }

  if (!paddingChanged && !center) return;
  map.easeTo({
    padding: nextPadding,
    ...(center ? { center } : {}),
    duration: animate ? 320 : 0,
    essential: true,
  });
}

export type MapStation = StationWithPricesAndDistance & {
  price: number;
  upgrade?: "98" | "U91" | null;
  freshnessTier?: FuelFreshnessTier;
  hoursOpen?: boolean | null;
};

type MarkerRecord = {
  marker: Marker;
  element: HTMLButtonElement;
  price: number;
  tone: "cheap" | "mid" | "high";
  selected: boolean;
  brand: string;
  name: string;
  freshnessTier: FuelFreshnessTier | "";
  closed: boolean;
};

type ClusterMarkerRecord = {
  marker: Marker;
  element: HTMLButtonElement;
  clusterId: number;
};

function getStationsSource(map: MapLibreMap): GeoJSONSource | null {
  try {
    const source = map.getSource("stations");
    if (!source || source.type !== "geojson") return null;
    return source as GeoJSONSource;
  } catch {
    return null;
  }
}

function geoJsonFeatureCount(map: MapLibreMap): number {
  const source = getStationsSource(map);
  if (!source) return 0;
  const raw = (
    source as GeoJSONSource & {
      _data?: { features?: unknown[] };
    }
  )._data;
  if (raw?.features) return raw.features.length;
  try {
    return map.querySourceFeatures("stations").length;
  } catch {
    return 0;
  }
}

type MapCamera = {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
};

function stationIsClosed(station: {
  openingHours?: string | null;
  is24Hours?: number | boolean | null;
  state?: string | null;
  hoursOpen?: boolean | null;
}): boolean {
  if (station.hoursOpen === false) return true;
  if (station.hoursOpen === true) return false;
  const status = stationHoursStatus({
    openingHours: station.openingHours,
    is24Hours: station.is24Hours,
    state: station.state,
  });
  return status ? !status.open : false;
}

function markerClassName(
  tone: "cheap" | "mid" | "high",
  selected: boolean,
  freshnessTier: FuelFreshnessTier | "",
  closed: boolean,
) {
  return cn(
    "fuel-price-pill",
    tone === "cheap" && "fuel-price-pill-cheap",
    tone === "mid" && "fuel-price-pill-mid",
    tone === "high" && "fuel-price-pill-high",
    selected && "fuel-price-pill-selected",
    closed && "fuel-price-pill-closed",
    mapPinFreshnessClass(freshnessTier || undefined),
  );
}

function applyMarkerChrome(
  record: MarkerRecord,
  price: number,
  tone: "cheap" | "mid" | "high",
  selected: boolean,
  brand: string,
  name: string,
  freshnessTier: FuelFreshnessTier | "",
  closed: boolean,
) {
  const { element } = record;
  const displayName = formatStationName(name);
  if (record.price !== price) {
    const label = element.querySelector(".fuel-price-pill-price");
    if (label) label.textContent = `${price.toFixed(1)}c`;
    element.dataset.price = price.toFixed(1);
    element.setAttribute("aria-label", `${displayName} ${price.toFixed(1)}c`);
    record.price = price;
  }
  if (
    record.tone !== tone ||
    record.selected !== selected ||
    record.freshnessTier !== freshnessTier ||
    record.closed !== closed
  ) {
    const preserved = [...element.classList].filter(
      (name) =>
        name.startsWith("maplibregl-") ||
        name === "fuel-price-pill-visible" ||
        name === "fuel-price-pill-entering" ||
        name === "fuel-price-pill-leaving" ||
        name === "fuel-price-pill-collision-dot",
    );
    element.className = markerClassName(tone, selected, freshnessTier, closed);
    for (const name of preserved) element.classList.add(name);
    element.dataset.freshnessTier = freshnessTier || "fresh";
    element.dataset.openState = closed ? "closed" : "open";
    record.tone = tone;
    record.selected = selected;
    record.freshnessTier = freshnessTier;
    record.closed = closed;
  }
  if (record.brand !== brand || record.name !== name) {
    const img = element.querySelector("img");
    if (img) img.src = brandLogoSrc(brand, name);
    const logo = element.querySelector(".fuel-price-pill-logo");
    if (logo instanceof HTMLElement) logo.dataset.brandLogo = resolveBrandId(brand, name);
    element.dataset.stationName = displayName;
    element.setAttribute("aria-label", `${displayName} ${price.toFixed(1)}c`);
    record.brand = brand;
    record.name = name;
  }
}

function createPriceMarker(
  price: number,
  tone: "cheap" | "mid" | "high",
  selected: boolean,
  brand: string,
  name: string,
  freshnessTier: FuelFreshnessTier | "",
  closed: boolean,
) {
  const displayName = formatStationName(name);
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute("aria-label", `${displayName} ${price.toFixed(1)}c`);
  el.dataset.stationName = displayName;
  el.dataset.price = price.toFixed(1);
  el.dataset.freshnessTier = freshnessTier || "fresh";
  el.dataset.openState = closed ? "closed" : "open";
  el.className = markerClassName(tone, selected, freshnessTier, closed);
  const logo = document.createElement("span");
  logo.className = "fuel-price-pill-logo fuel-brand-logo";
  logo.setAttribute("aria-hidden", "true");
  logo.dataset.brandLogo = resolveBrandId(brand, name);
  const img = document.createElement("img");
  img.src = brandLogoSrc(brand, name);
  img.alt = "";
  img.draggable = false;
  logo.append(img);
  const label = document.createElement("span");
  label.className = "fuel-price-pill-price";
  label.textContent = `${price.toFixed(1)}c`;
  el.append(logo, label);
  return el;
}

function toGeoJson(
  stations: MapStation[],
  thresholds: { q1: number; median: number },
  options?: { selectedId?: number | null; cheapestId?: number | null },
) {
  return {
    type: "FeatureCollection" as const,
    features: stations.map((station) => {
      const selected = station.id === options?.selectedId;
      const cheapest = station.id === options?.cheapestId;
      return {
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [station.longitude, station.latitude],
        },
        properties: {
          id: station.id,
          price: station.price,
          tone: toneFromThresholds(station.price, thresholds),
          freshness: station.freshnessTier ?? "fresh",
          selected: selected ? 1 : 0,
          cheapest: cheapest ? 1 : 0,
          closed: stationIsClosed(station) ? 1 : 0,
          priority: pinPriority({ selected, cheapest }),
        },
      };
    }),
  };
}

function readCamera(map: MapLibreMap): MapCamera {
  const center = map.getCenter();
  return {
    center: [center.lng, center.lat],
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
  };
}

function restoreCamera(map: MapLibreMap, camera: MapCamera | null) {
  if (!camera) return;
  map.jumpTo({
    center: camera.center,
    zoom: camera.zoom,
    bearing: camera.bearing,
    pitch: camera.pitch,
  });
}

function mapStyleUrl(dark: boolean) {
  return dark ? MAP_STYLE_DARK : MAP_STYLE_LIGHT;
}

function stationsDataKey(stations: MapStation[]) {
  if (stations.length === 0) return "0";
  let acc = stations.length;
  const step = Math.max(1, Math.floor(stations.length / 16));
  for (let i = 0; i < stations.length; i += step) {
    const row = stations[i]!;
    acc =
      (acc * 33 +
        row.id +
        Math.round(row.price * 10) +
        (row.freshnessTier ?? "fresh").length +
        (stationIsClosed(row) ? 7 : 0)) |
      0;
  }
  return `${stations.length}:${acc}`;
}

function stationsForMapView(map: MapLibreMap, stations: MapStation[]) {
  const bounds = map.getBounds();
  const south = bounds.getSouth();
  const north = bounds.getNorth();
  const west = bounds.getWest();
  const east = bounds.getEast();
  const latPad = Math.max(0.04, (north - south) * 0.45);
  const lngPad = Math.max(0.04, (east - west) * 0.45);
  const minLat = south - latPad;
  const maxLat = north + latPad;
  const minLng = west - lngPad;
  const maxLng = east + lngPad;
  const filtered = stations.filter(
    (station) =>
      station.latitude >= minLat &&
      station.latitude <= maxLat &&
      station.longitude >= minLng &&
      station.longitude <= maxLng,
  );
  if (filtered.length <= MAX_MAP_FEATURES) return filtered;
  const centre = map.getCenter();
  return filtered
    .slice()
    .sort((left, right) => {
      const leftDelta =
        (left.latitude - centre.lat) ** 2 + (left.longitude - centre.lng) ** 2;
      const rightDelta =
        (right.latitude - centre.lat) ** 2 + (right.longitude - centre.lng) ** 2;
      return leftDelta - rightDelta;
    })
    .slice(0, MAX_MAP_FEATURES);
}

function mapBoundsKey(map: MapLibreMap) {
  const bounds = map.getBounds();
  return [
    bounds.getSouth().toFixed(3),
    bounds.getWest().toFixed(3),
    bounds.getNorth().toFixed(3),
    bounds.getEast().toFixed(3),
    map.getZoom().toFixed(2),
  ].join(":");
}

function clusterToneColor(thresholds: { q1: number; median: number }): ExpressionSpecification {
  return [
    "case",
    ["<", ["get", "minPrice"], thresholds.q1],
    "#059669",
    ["<", ["get", "minPrice"], thresholds.median],
    "#475569",
    "#d97706",
  ] as ExpressionSpecification;
}

function applyClusterVisuals(
  map: MapLibreMap,
  thresholds: { q1: number; median: number },
) {
  try {
    if (!map.getLayer("clusters")) return;
    map.setPaintProperty("clusters", "circle-color", clusterToneColor(thresholds));
  } catch {
    // style reload in progress
  }
}

function createClusterBadge(minPrice: number, count: number) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "fuel-cluster-badge";
  el.setAttribute(
    "aria-label",
    `Cluster of ${count} stations from ${Math.round(minPrice)} cents`,
  );
  const priceLine = document.createElement("span");
  priceLine.className = "fuel-cluster-badge-price";
  priceLine.textContent = `${Math.round(minPrice)}c`;
  const countLine = document.createElement("span");
  countLine.className = "fuel-cluster-badge-count";
  countLine.textContent = String(count);
  el.append(priceLine, countLine);
  return el;
}

function installStationOverlays(
  map: MapLibreMap,
  dark: boolean,
  origin: { lat: number; lng: number },
) {
  if (map.getSource("stations") && map.getLayer("unclustered")) return;
  if (map.getLayer("unclustered")) map.removeLayer("unclustered");
  if (map.getLayer("clusters")) map.removeLayer("clusters");
  if (map.getLayer("origin-marker")) map.removeLayer("origin-marker");
  if (map.getLayer("origin-halo")) map.removeLayer("origin-halo");
  if (map.getSource("stations")) map.removeSource("stations");
  if (map.getSource("origin")) map.removeSource("origin");

  map.addSource("stations", {
    type: "geojson",
    data: { type: "FeatureCollection", features: [] },
    promoteId: "id",
    cluster: true,
    clusterRadius: 56,
    clusterMaxZoom: MAP_CLUSTER_MAX_ZOOM,
    clusterProperties: {
      minPrice: ["min", ["get", "price"]],
    },
  });

  map.addSource("origin", {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [origin.lng, origin.lat],
          },
          properties: {},
        },
      ],
    },
  });

  map.addLayer({
    id: "origin-halo",
    type: "circle",
    source: "origin",
    paint: {
      "circle-radius": 11,
      "circle-color": dark ? "#fafafa" : "#0a0a0a",
      "circle-opacity": 0.16,
    },
  });

  map.addLayer({
    id: "origin-marker",
    type: "circle",
    source: "origin",
    paint: {
      "circle-radius": 6,
      "circle-color": dark ? "#fafafa" : "#0a0a0a",
      "circle-stroke-width": 2,
      "circle-stroke-color": dark ? "#0a0a0a" : "#fafafa",
    },
  });

  map.addLayer({
    id: "clusters",
    type: "circle",
    source: "stations",
    filter: [
      "all",
      ["has", "point_count"],
      ["<", ["zoom"], MAP_PILL_ZOOM],
    ],
    paint: {
      "circle-color": "#475569",
      "circle-radius": [
        "interpolate",
        ["linear"],
        ["get", "point_count"],
        2,
        16,
        24,
        18,
        120,
        20,
        500,
        22,
      ],
      "circle-stroke-width": 2,
      "circle-stroke-color": "#ffffff",
    },
  });

  map.addLayer({
    id: "unclustered",
    type: "circle",
    source: "stations",
    filter: [
      "all",
      ["!", ["has", "point_count"]],
      ["<", ["zoom"], MAP_PILL_ZOOM],
    ],
    layout: {
      "circle-sort-key": ["get", "priority"],
    },
    paint: {
      "circle-radius": [
        "interpolate",
        ["linear"],
        ["zoom"],
        8,
        8,
        10,
        14,
        MAP_PILL_ZOOM - 0.01,
        20,
      ],
      "circle-color": [
        "case",
        ["==", ["get", "freshness"], "stale"],
        "#94a3b8",
        ["==", ["get", "freshness"], "expired"],
        "#94a3b8",
        [
          "match",
          ["get", "tone"],
          "cheap",
          "#059669",
          "high",
          "#d97706",
          "#475569",
        ],
      ],
      "circle-opacity": [
        "case",
        ["==", ["get", "closed"], 1],
        0.38,
        ["==", ["get", "freshness"], "stale"],
        0.45,
        ["==", ["get", "freshness"], "expired"],
        0.45,
        1,
      ],
      "circle-stroke-width": [
        "case",
        ["==", ["get", "freshness"], "aging"],
        3,
        2,
      ],
      "circle-stroke-color": [
        "case",
        ["==", ["get", "freshness"], "aging"],
        "#f59e0b",
        "#ffffff",
      ],
    },
  });
}

function applyDarkMapAccents(map: MapLibreMap) {
  const setFill = (layer: string, color: string) => {
    if (map.getLayer(layer)) map.setPaintProperty(layer, "fill-color", color);
  };
  const setLine = (layer: string, color: string) => {
    if (map.getLayer(layer)) map.setPaintProperty(layer, "line-color", color);
  };
  setFill("water", "#16344a");
  setFill("landuse_park", "#1b3326");
  setFill("landcover_wood", "#1a2c22");
  setLine("waterway", "#1d4a66");
  setLine("highway_motorway_inner", "#3d4a3a");
  setLine("highway_major_inner", "#2a3330");
}

function restoreMapAfterStyleLoad(
  map: MapLibreMap,
  dark: boolean,
  origin: { lat: number; lng: number },
  stationSheetOpen = false,
) {
  try {
    installStationOverlays(map, dark, origin);
    if (dark) applyDarkMapAccents(map);
    map.resize();
    applyMapPadding(map, stationSheetOpen);
  } catch {
    // Style reloads can race the first paint of a cached style; the idle/load
    // handlers retry overlay install once the style is ready.
  }
}

export function StationMap({
  stations,
  origin,
  selectedId,
  cheapestId,
  hoveredId,
  onSelect,
  onHover,
  onMoveEnd,
  onUserMoveStart,
  onMapBackgroundClick,
  className,
  initialZoom = 13,
  urlZoom = null,
  panCameraOnSelect = true,
  stationSheetOpen = false,
  dark = false,
  fitBounds = null,
  fitKey = 0,
}: {
  stations: MapStation[];
  origin: { lat: number; lng: number };
  lowestPrice?: number;
  selectedId?: number | null;
  cheapestId?: number | null;
  hoveredId?: number | null;
  onSelect?: (id: number) => void;
  onHover?: (id: number | null) => void;
  onMoveEnd?: (view: {
    lat: number;
    lng: number;
    zoom: number;
    bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  }) => void;
  onUserMoveStart?: () => void;
  onMapBackgroundClick?: () => void;
  className?: string;
  initialZoom?: number;
  urlZoom?: number | null;
  panCameraOnSelect?: boolean;
  stationSheetOpen?: boolean;
  dark?: boolean;
  fitBounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number } | null;
  fitKey?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Map<number, MarkerRecord>>(new Map());
  const clusterMarkersRef = useRef<Map<number, ClusterMarkerRecord>>(new Map());
  const stationsRef = useRef(stations);
  const selectedIdRef = useRef(selectedId);
  const cheapestIdRef = useRef(cheapestId);
  const hoveredIdRef = useRef(hoveredId);
  const onSelectRef = useRef(onSelect);
  const onHoverRef = useRef(onHover);
  const onMoveEndRef = useRef(onMoveEnd);
  const onUserMoveStartRef = useRef(onUserMoveStart);
  const onMapBackgroundClickRef = useRef(onMapBackgroundClick);
  const panCameraOnSelectRef = useRef(panCameraOnSelect);
  const stationSheetOpenRef = useRef(stationSheetOpen);
  const originRef = useRef(origin);
  const [documentDark, setDocumentDark] = useState(
    () =>
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark"),
  );
  const resolvedDark = dark || documentDark;
  const darkRef = useRef(resolvedDark);
  const cameraRef = useRef<MapCamera | null>(null);
  const appliedFitKeyRef = useRef<number | null>(null);
  const appliedOriginRef = useRef<{ lat: number; lng: number } | null>(null);
  const styleUrlRef = useRef(mapStyleUrl(resolvedDark));
  const stationsDataKeyRef = useRef("");
  const idleLayerCommitRef = useRef<number | null>(null);
  const pillRemovalTimerRef = useRef<number | null>(null);
  const pillCollisionRafRef = useRef<number | null>(null);
  const pillDisplayModesRef = useRef<Map<number, PillDisplayMode>>(new Map());
  const pillCollisionZoomRef = useRef<number | null>(null);
  const bootZoomRef = useRef(initialZoom);
  const commitMapLayersRef = useRef<
    (map: MapLibreMap, force?: boolean) => void
  >(() => undefined);
  const appliedOriginKeyRef = useRef("");
  const mapInstanceIdRef = useRef(0);
  const markerPresentationRef = useRef<MapMarkerPresentation | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [styleEpoch, setStyleEpoch] = useState(0);
  const [bearing, setBearing] = useState(0);
  const [pitch, setPitch] = useState(0);
  const showCompass = Math.abs(bearing) > 1 || Math.abs(pitch) > 1;

  useEffect(() => {
    const sync = () => {
      setDocumentDark(document.documentElement.classList.contains("dark"));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    stationsRef.current = stations;
    selectedIdRef.current = selectedId;
    cheapestIdRef.current = cheapestId;
    hoveredIdRef.current = hoveredId;
    onSelectRef.current = onSelect;
    onHoverRef.current = onHover;
    onMoveEndRef.current = onMoveEnd;
    onUserMoveStartRef.current = onUserMoveStart;
    onMapBackgroundClickRef.current = onMapBackgroundClick;
    panCameraOnSelectRef.current = panCameraOnSelect;
    stationSheetOpenRef.current = stationSheetOpen;
    originRef.current = origin;
    darkRef.current = resolvedDark;
  }, [
    resolvedDark,
    cheapestId,
    hoveredId,
    onHover,
    onMoveEnd,
    onUserMoveStart,
    onMapBackgroundClick,
    panCameraOnSelect,
    onSelect,
    origin,
    selectedId,
    stations,
    stationSheetOpen,
  ]);

  const emitViewport = (map: MapLibreMap) => {
    const bounds = map.getBounds();
    cameraRef.current = readCamera(map);
    onMoveEndRef.current?.({
      lat: map.getCenter().lat,
      lng: map.getCenter().lng,
      zoom: map.getZoom(),
      bounds: {
        minLat: bounds.getSouth(),
        maxLat: bounds.getNorth(),
        minLng: bounds.getWest(),
        maxLng: bounds.getEast(),
      },
    });
  };

  const flushLeavingPills = (map: MapLibreMap) => {
    if (showDomPricePills(map.getZoom())) return;
    for (const [id, record] of markersRef.current) {
      if (record.element.classList.contains("fuel-price-pill-leaving")) {
        record.marker.remove();
        markersRef.current.delete(id);
      }
    }
  };

  const scheduleLeavingPillCleanup = (map: MapLibreMap) => {
    if (pillRemovalTimerRef.current != null) {
      window.clearTimeout(pillRemovalTimerRef.current);
    }
    pillRemovalTimerRef.current = window.setTimeout(() => {
      pillRemovalTimerRef.current = null;
      flushLeavingPills(map);
    }, PILL_FADE_MS + 40);
  };

  const attachMarkerHandlers = (element: HTMLButtonElement, stationId: number) => {
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      onSelectRef.current?.(stationId);
    });
    element.addEventListener("mouseenter", () => onHoverRef.current?.(stationId));
    element.addEventListener("mouseleave", () => onHoverRef.current?.(null));
  };

  const syncMarkerChromeOnly = (map: MapLibreMap) => {
    if (!map.getLayer("unclustered")) return;
    if (!showDomPricePills(map.getZoom())) return;
    const bounds = map.getBounds();
    const currentStations = stationsRef.current;
    const visibleStations = currentStations.filter((station) =>
      bounds.contains([station.longitude, station.latitude]),
    );
    const thresholds = priceToneThresholds(
      visibleStations.map((station) => station.price),
    );
    for (const [stationId, record] of markersRef.current) {
      const station = currentStations.find((row) => row.id === stationId);
      if (!station) continue;
      const selected =
        station.id === selectedIdRef.current || station.id === hoveredIdRef.current;
      const cheapest = station.id === cheapestIdRef.current;
      const tone = toneFromThresholds(station.price, thresholds);
      applyMarkerChrome(
        record,
        station.price,
        tone,
        selected,
        station.brand,
        station.name,
        station.freshnessTier ?? "",
        stationIsClosed(station),
      );
      record.element.style.zIndex = pinZIndex({ selected, cheapest });
    }
  };

  const applyPillCollisions = (map: MapLibreMap) => {
    if (
      typeof window !== "undefined" &&
      (window as Window & { __FUEL_DISABLE_PILL_COLLISION?: boolean })
        .__FUEL_DISABLE_PILL_COLLISION
    ) {
      return;
    }
    if (!showDomPricePills(map.getZoom())) return;
    const collisionT0 = performance.now();
    const selectedId = selectedIdRef.current;
    const hoveredId = hoveredIdRef.current;
    const candidates: PillCollisionCandidate[] = [];
    for (const [stationId, record] of markersRef.current) {
      if (record.element.classList.contains("fuel-price-pill-leaving")) continue;
      const point = map.project(record.marker.getLngLat());
      candidates.push({
        id: stationId,
        price: record.price,
        selected: stationId === selectedId,
        hovered: stationId === hoveredId,
        rect: pillScreenRect(point, "full"),
      });
    }
    const zoom = map.getZoom();
    const previousZoom = pillCollisionZoomRef.current;
    const zoomDelta = previousZoom == null ? 1 : zoom - previousZoom;
    pillCollisionZoomRef.current = zoom;
    const modes = resolvePillDisplayModes(
      candidates,
      pillDisplayModesRef.current,
      zoomDelta,
    );
    pillDisplayModesRef.current = modes;
    for (const [stationId, record] of markersRef.current) {
      const mode = modes.get(stationId) ?? "full";
      record.element.classList.toggle(
        "fuel-price-pill-collision-dot",
        mode === "dot",
      );
      record.element.classList.remove("fuel-price-pill-collision-hidden");
    }
    const collisionMs = performance.now() - collisionT0;
    const win = window as Window & {
      __fuelCollisionSamples?: { ms: number }[];
      __fuelLastCommitMs?: Record<string, number>;
    };
    win.__fuelCollisionSamples?.push({ ms: collisionMs });
    if (win.__fuelLastCommitMs) {
      win.__fuelLastCommitMs.collision = collisionMs;
    }
  };

  const schedulePillCollisionPass = (map: MapLibreMap) => {
    if (!showDomPricePills(map.getZoom())) return;
    if (pillCollisionRafRef.current != null) {
      window.cancelAnimationFrame(pillCollisionRafRef.current);
    }
    pillCollisionRafRef.current = window.requestAnimationFrame(() => {
      pillCollisionRafRef.current = null;
      const current = mapRef.current;
      if (!current || current !== map) return;
      applyPillCollisions(current);
    });
  };

  const syncMarkers = (map: MapLibreMap) => {
    if (!map.getLayer("unclustered")) return;

    const currentStations = stationsRef.current;
    const zoom = map.getZoom();
    const bounds = map.getBounds();
    const visibleStations = currentStations.filter((station) =>
      bounds.contains([station.longitude, station.latitude]),
    );
    const prices = visibleStations.map((station) => station.price);
    const thresholds = priceToneThresholds(prices);
    const existing = markersRef.current;
    const showPills = showDomPricePills(zoom);

    map.setLayoutProperty(
      "unclustered",
      "visibility",
      showPills ? "none" : "visible",
    );

    if (!showPills) {
      for (const record of existing.values()) {
        record.element.classList.add("fuel-price-pill-leaving");
        record.element.classList.remove("fuel-price-pill-visible");
      }
      scheduleLeavingPillCleanup(map);
      return;
    }

    const visible = visibleStations.slice(0, MAX_DOM_MARKERS);
    const visibleIds = new Set(visible.map((station) => station.id));

    for (const [id, record] of existing) {
      if (!visibleIds.has(id)) {
        record.element.classList.add("fuel-price-pill-leaving");
        record.element.classList.remove("fuel-price-pill-visible");
      }
    }
    scheduleLeavingPillCleanup(map);

    for (const station of visible) {
      const selected =
        station.id === selectedIdRef.current || station.id === hoveredIdRef.current;
      const cheapest = station.id === cheapestIdRef.current;
      const tone = toneFromThresholds(station.price, thresholds);
      const freshnessTier = station.freshnessTier ?? "";
      const closed = stationIsClosed(station);
      const current = existing.get(station.id);
      if (current) {
        current.element.classList.remove("fuel-price-pill-leaving");
        current.element.classList.add("fuel-price-pill-visible");
        applyMarkerChrome(
          current,
          station.price,
          tone,
          selected,
          station.brand,
          station.name,
          freshnessTier,
          closed,
        );
        current.element.style.zIndex = pinZIndex({ selected, cheapest });
        current.element.dataset.pinPriority = pinZIndex({ selected, cheapest });
        current.element.dataset.stationId = String(station.id);
        current.marker.setLngLat([station.longitude, station.latitude]);
        continue;
      }

      const element = createPriceMarker(
        station.price,
        tone,
        selected,
        station.brand,
        station.name,
        freshnessTier,
        closed,
      );
      element.dataset.stationId = String(station.id);
      element.classList.add("fuel-price-pill-entering");
      element.style.zIndex = pinZIndex({ selected, cheapest });
      element.dataset.pinPriority = pinZIndex({ selected, cheapest });
      attachMarkerHandlers(element, station.id);
      const marker = new Marker({ element, anchor: "bottom" })
        .setLngLat([station.longitude, station.latitude])
        .addTo(map);
      window.requestAnimationFrame(() => {
        element.classList.add("fuel-price-pill-visible");
        element.classList.remove("fuel-price-pill-entering");
      });
      existing.set(station.id, {
        marker,
        element,
        price: station.price,
        tone,
        selected,
        brand: station.brand,
        name: station.name,
        freshnessTier,
        closed,
      });
    }
  };

  const syncClusterMarkers = (map: MapLibreMap) => {
    const zoom = map.getZoom();
    const existing = clusterMarkersRef.current;
    let hasClusterLayer = false;
    try {
      hasClusterLayer = Boolean(map.getLayer("clusters"));
    } catch {
      return;
    }
    if (!showVectorStationMarkers(zoom) || !hasClusterLayer) {
      for (const record of existing.values()) record.marker.remove();
      existing.clear();
      return;
    }

    let features: ReturnType<MapLibreMap["queryRenderedFeatures"]> = [];
    try {
      features = map.queryRenderedFeatures({ layers: ["clusters"] });
    } catch {
      return;
    }

  const byClusterId = new Map<number, (typeof features)[number]>();
  for (const feature of features) {
      const clusterId = feature.properties?.cluster_id;
      if (clusterId == null || feature.geometry.type !== "Point") continue;
      if (!byClusterId.has(clusterId)) byClusterId.set(clusterId, feature);
    }

    const activeIds = new Set(byClusterId.keys());
    for (const [clusterId, record] of existing) {
      if (!activeIds.has(clusterId)) {
        record.marker.remove();
        existing.delete(clusterId);
      }
    }

    for (const [clusterId, feature] of byClusterId) {
      const minPrice = Number(feature.properties?.minPrice ?? 0);
      const count = Number(feature.properties?.point_count ?? 0);
      const coords = feature.geometry.coordinates as [number, number];
      const current = existing.get(clusterId);
      if (current) {
        current.marker.setLngLat(coords);
        current.element.querySelector(".fuel-cluster-badge-price")!.textContent =
          `${Math.round(minPrice)}c`;
        current.element.querySelector(".fuel-cluster-badge-count")!.textContent =
          String(count);
        continue;
      }

      const element = createClusterBadge(minPrice, count);
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        const currentMap = mapRef.current;
        const source = currentMap ? getStationsSource(currentMap) : null;
        if (!currentMap || !source) return;
        void source.getClusterExpansionZoom(clusterId).then((nextZoom) => {
          currentMap.easeTo({
            center: coords,
            zoom: nextZoom,
          });
        });
      });
      const marker = new Marker({ element, anchor: "center" })
        .setLngLat(coords)
        .addTo(map);
      existing.set(clusterId, { marker, element, clusterId });
    }
  };

  const refreshStationData = useCallback(
    (map: MapLibreMap, force = false) => {
      const zoom = map.getZoom();
      const pillMode = showDomPricePills(zoom);
      const inView = stationsForMapView(map, stationsRef.current);
      const stationKey = stationsDataKey(inView);
      const key = pillMode
        ? `pill:${stationKey}`
        : `${mapBoundsKey(map)}|${stationKey}`;
      const prices = inView.map((station) => station.price);
      const thresholds = priceToneThresholds(prices);
      const source = getStationsSource(map);
      if (force || key !== stationsDataKeyRef.current) {
        stationsDataKeyRef.current = key;
        const nextData = toGeoJson(inView, thresholds, {
          selectedId: selectedIdRef.current,
          cheapestId: cheapestIdRef.current,
        });
        if (source) {
          source.setData(nextData);
          applyClusterVisuals(map, thresholds);
          const expected = nextData.features.length;
          if (expected > 0) {
            const payload = nextData;
            window.requestAnimationFrame(() => {
              const live = mapRef.current;
              if (!live || getStationsSource(live) !== source) return;
              if (geoJsonFeatureCount(live) === 0) {
                stationsDataKeyRef.current = "";
                source.setData(payload);
                applyClusterVisuals(live, thresholds);
                commitMapLayersRef.current(live, true);
              }
            });
          }
        }
      }
      const originKey = `${originRef.current.lat.toFixed(5)}:${originRef.current.lng.toFixed(5)}:${darkRef.current ? "d" : "l"}`;
      if (originKey !== appliedOriginKeyRef.current) {
        appliedOriginKeyRef.current = originKey;
        const originSource = map.getSource("origin") as GeoJSONSource | undefined;
        originSource?.setData({
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              geometry: {
                type: "Point",
                coordinates: [originRef.current.lng, originRef.current.lat],
              },
              properties: {},
            },
          ],
        });
      }
    },
    [],
  );

  const commitMapLayers = useCallback(
    (map: MapLibreMap, force = false) => {
      if (map.isZooming() || map.isMoving()) return;
      const win = window as Window & {
        __fuelLastCommitMs?: Record<string, number>;
        __FUEL_MAP_PROFILE?: boolean;
      };
      const profile = Boolean(win.__FUEL_MAP_PROFILE);
      const totalT0 = performance.now();
      const phase = (name: string, run: () => void) => {
        const t0 = performance.now();
        run();
        const ms = performance.now() - t0;
        if (win.__fuelLastCommitMs) win.__fuelLastCommitMs[name] = ms;
        return ms;
      };
      if (profile) win.__fuelLastCommitMs = {};
      if (profile) {
        phase("refreshStationData", () => refreshStationData(map, force));
        phase("syncMarkers", () => syncMarkers(map));
        phase("syncClusterMarkers", () => syncClusterMarkers(map));
        phase("schedulePillCollisionPass", () => schedulePillCollisionPass(map));
      } else {
        refreshStationData(map, force);
        syncMarkers(map);
        syncClusterMarkers(map);
        schedulePillCollisionPass(map);
      }
      markerPresentationRef.current = mapMarkerPresentation(map.getZoom());
      scheduleNeighborZoomTileWarmup(map);
      if (win.__fuelLastCommitMs) {
        win.__fuelLastCommitMs.total = performance.now() - totalT0;
      }
    },
    [refreshStationData],
  );

  useEffect(() => {
    commitMapLayersRef.current = commitMapLayers;
  }, [commitMapLayers]);

  const queueIdleLayerCommit = useCallback(
    (force = false) => {
      const map = mapRef.current;
      if (!map || !ready) return;
      if (idleLayerCommitRef.current != null) {
        window.cancelAnimationFrame(idleLayerCommitRef.current);
      }
      idleLayerCommitRef.current = window.requestAnimationFrame(() => {
        idleLayerCommitRef.current = null;
        const current = mapRef.current;
        if (!current) return;
        if (current.isZooming() || current.isMoving()) {
          current.once("idle", () => commitMapLayers(current, force));
          return;
        }
        commitMapLayers(current, force);
      });
    },
    [commitMapLayers, ready],
  );

  useEffect(() => {
    const container = containerRef.current;
    const host = hostRef.current;
    if (!container || failed) return;

    let cancelled = false;
    let map: MapLibreMap | undefined;
    const markers = markersRef.current;

    if (typeof window === "undefined" || !window.WebGLRenderingContext) {
      setFailed(true);
      return;
    }

    const bindLayerClicks = (current: MapLibreMap) => {
      current.on("click", "clusters", (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        const clusterId = feature?.properties?.cluster_id;
        const currentMap = mapRef.current;
        const source = currentMap ? getStationsSource(currentMap) : null;
        if (!currentMap || clusterId === undefined || !source) return;
        void source.getClusterExpansionZoom(clusterId).then((zoom) => {
          const geometry = feature?.geometry;
          if (!geometry || geometry.type !== "Point") return;
          currentMap.easeTo({
            center: geometry.coordinates as [number, number],
            zoom,
          });
        });
      });

      current.on("click", "unclustered", (event: MapLayerMouseEvent) => {
        const id = Number(event.features?.[0]?.properties?.id);
        if (Number.isFinite(id)) onSelectRef.current?.(id);
      });

      current.on("click", (event: MapLayerMouseEvent) => {
        const target = event.originalEvent.target;
        if (
          target instanceof HTMLElement &&
          target.closest(".fuel-price-pill, .fuel-cluster-badge")
        ) {
          return;
        }
        const hit = current.queryRenderedFeatures(event.point, {
          layers: ["clusters", "unclustered"],
        });
        if (hit.length > 0) return;
        onMapBackgroundClickRef.current?.();
      });
    };

    try {
      const camera = cameraRef.current;
      mapInstanceIdRef.current += 1;
      const mapInstanceId = mapInstanceIdRef.current;
      map = new MapLibreMap({
        container,
        style: mapStyleUrl(darkRef.current),
        center: camera?.center ?? [originRef.current.lng, originRef.current.lat],
        zoom: camera?.zoom ?? bootZoomRef.current,
        bearing: camera?.bearing ?? 0,
        pitch: camera?.pitch ?? 0,
        attributionControl: { compact: true },
        fadeDuration: 0,
        refreshExpiredTiles: false,
        maxTileCacheSize: 320,
        canvasContextAttributes: {
          preserveDrawingBuffer: TEST_PRESERVE_DRAW,
        },
      });
      (map as MapLibreMap & { __fuelFlickerId?: number }).__fuelFlickerId =
        mapInstanceId;
      styleUrlRef.current = mapStyleUrl(darkRef.current);
      if (window.matchMedia("(min-width: 768px)").matches) {
        map.addControl(new NavigationControl({ showCompass: false }), "bottom-left");
      }
      map.resize();
      applyMapPadding(map, stationSheetOpenRef.current);
      mapRef.current = map;
      (container as HTMLDivElement & { __fuelMap?: MapLibreMap }).__fuelMap = map;
      if (host) {
        (host as HTMLDivElement & { __fuelMap?: MapLibreMap }).__fuelMap = map;
      }

      map.on("load", () => {
        if (cancelled || !map) return;
        installStationOverlays(map, darkRef.current, originRef.current);
        if (darkRef.current) applyDarkMapAccents(map);
        bindLayerClicks(map);
        restoreCamera(map, cameraRef.current);
        setBearing(map.getBearing());
        setPitch(map.getPitch());
        setReady(true);
        emitViewport(map);
        commitMapLayersRef.current(map, true);
      });

      map.on("error", (event) => {
        const message =
          event && typeof event === "object" && "error" in event
            ? String((event as { error?: { message?: string } }).error?.message ?? "")
            : "";
        if (!cancelled && /worker|webgl|failed to initialize/i.test(message)) {
          setFailed(true);
        }
      });
    } catch {
      setFailed(true);
      return;
    }

    return () => {
      cancelled = true;
      if (idleLayerCommitRef.current != null) {
        window.cancelAnimationFrame(idleLayerCommitRef.current);
        idleLayerCommitRef.current = null;
      }
      if (pillRemovalTimerRef.current != null) {
        window.clearTimeout(pillRemovalTimerRef.current);
        pillRemovalTimerRef.current = null;
      }
      if (pillCollisionRafRef.current != null) {
        window.cancelAnimationFrame(pillCollisionRafRef.current);
        pillCollisionRafRef.current = null;
      }
      if (map) cameraRef.current = readCamera(map);
      for (const record of markers.values()) record.marker.remove();
      markers.clear();
      for (const record of clusterMarkersRef.current.values()) record.marker.remove();
      clusterMarkersRef.current.clear();
      map?.remove();
      mapRef.current = null;
      if (host) {
        delete (host as HTMLDivElement & { __fuelMap?: MapLibreMap }).__fuelMap;
      }
      setReady(false);
    };
  }, [failed]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const nextStyle = mapStyleUrl(resolvedDark);
    if (!shouldReloadMapStyle(styleUrlRef.current, nextStyle)) return;

    const camera = readCamera(map);
    cameraRef.current = camera;
    styleUrlRef.current = nextStyle;

    let settled = false;
    const finishStyleReload = () => {
      if (settled) return;
      const current = mapRef.current;
      if (!current) return;
      settled = true;
      restoreMapAfterStyleLoad(
        current,
        resolvedDark,
        originRef.current,
        stationSheetOpenRef.current,
      );
      stationsDataKeyRef.current = "";
      markerPresentationRef.current = null;
      restoreCamera(current, cameraRef.current);
      commitMapLayers(current, true);
      emitViewport(current);
      setBearing(current.getBearing());
      setPitch(current.getPitch());
      setStyleEpoch((value) => value + 1);
    };

    map.on("style.load", finishStyleReload);
    map.setStyle(nextStyle);
    const fallback = window.setTimeout(finishStyleReload, 8_000);

    return () => {
      window.clearTimeout(fallback);
      map.off("style.load", finishStyleReload);
    };
  }, [resolvedDark, ready, commitMapLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (fitBounds) {
      if (appliedFitKeyRef.current === fitKey) return;
      appliedFitKeyRef.current = fitKey;
      applyMapPadding(map, stationSheetOpenRef.current);
      const bounds: [[number, number], [number, number]] = [
        [fitBounds.minLng, fitBounds.minLat],
        [fitBounds.maxLng, fitBounds.maxLat],
      ];
      if (map.cameraForBounds(bounds, { maxZoom: 14 })) {
        map.fitBounds(bounds, {
          duration: 400,
          maxZoom: 14,
        });
      } else {
        map.easeTo({
          center: [origin.lng, origin.lat],
          duration: 400,
        });
      }
      return;
    }
    const previousOrigin = appliedOriginRef.current;
    if (
      previousOrigin &&
      previousOrigin.lat === origin.lat &&
      previousOrigin.lng === origin.lng &&
      appliedFitKeyRef.current === fitKey
    ) {
      return;
    }
    appliedOriginRef.current = { lat: origin.lat, lng: origin.lng };
    appliedFitKeyRef.current = fitKey;
    applyMapPadding(map, stationSheetOpenRef.current);
    map.easeTo({
      center: [origin.lng, origin.lat],
      duration: 400,
    });
  }, [fitBounds, fitKey, origin.lat, origin.lng, ready]);

  useEffect(() => {
    if (!ready) return;
    queueIdleLayerCommit();
  }, [stations, origin.lat, origin.lng, ready, styleEpoch, queueIdleLayerCommit]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    syncMarkerChromeOnly(map);
  }, [selectedId, cheapestId, hoveredId, ready]);

  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !ready || !container) return;
    const resize = () => {
      map.resize();
      applyMapPadding(map, stationSheetOpenRef.current);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [ready, styleEpoch]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || urlZoom == null) return;
    if (Math.abs(map.getZoom() - urlZoom) < 0.05) return;
    map.jumpTo({ zoom: urlZoom });
  }, [urlZoom, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const station =
      selectedId == null
        ? null
        : (stationsRef.current.find((row) => row.id === selectedId) ?? null);
    syncMapForStationSheet(map, {
      stationSheetOpen,
      station,
      panCameraOnSelect: panCameraOnSelectRef.current,
    });
  }, [selectedId, stationSheetOpen, ready]);

  useEffect(() => {
    if (!ready || !stationSheetOpen) return;
    const map = mapRef.current;
    if (!map) return;
    let lastInset = -1;
    let resize: ResizeObserver | null = null;
    const syncSheetCamera = () => {
      const current = mapRef.current;
      if (!current || !stationSheetOpenRef.current) return;
      const inset = sheetBottomInsetPx(current.getContainer());
      const sheet = document.querySelector("[data-testid=app-sheet]");
      if (sheet && resize && sheet !== observedSheet) {
        if (observedSheet) resize.unobserve(observedSheet);
        resize.observe(sheet);
        observedSheet = sheet;
      }
      if (inset === lastInset) return;
      lastInset = inset;
      if (inset <= 0) return;
      const station =
        selectedIdRef.current == null
          ? null
          : (stationsRef.current.find((row) => row.id === selectedIdRef.current) ??
            null);
      syncMapForStationSheet(current, {
        stationSheetOpen: true,
        station,
        panCameraOnSelect: panCameraOnSelectRef.current,
      });
    };
    let observedSheet: Element | null = null;
    const observer = new MutationObserver(syncSheetCamera);
    observer.observe(document.body, { childList: true, subtree: true });
    resize = new ResizeObserver(syncSheetCamera);
    syncSheetCamera();
    return () => {
      observer.disconnect();
      resize?.disconnect();
    };
  }, [ready, stationSheetOpen, selectedId]);

  useEffect(() => {
    if (!ready || stations.length === 0) return;
    queueIdleLayerCommit(true);
  }, [ready, stations.length, queueIdleLayerCommit]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    const syncOrientation = () => {
      const current = mapRef.current;
      if (!current) return;
      const nextBearing = current.getBearing();
      const nextPitch = current.getPitch();
      setBearing((prev) => (prev === nextBearing ? prev : nextBearing));
      setPitch((prev) => (prev === nextPitch ? prev : nextPitch));
    };
    const onMoveEndInternal = () => {
      const current = mapRef.current;
      if (!current) return;
      window.requestAnimationFrame(() => {
        const live = mapRef.current;
        if (!live) return;
        emitViewport(live);
      });
    };
    const onIdle = () => {
      queueIdleLayerCommit();
    };
    const onDragStart = () => {
      onUserMoveStartRef.current?.();
    };
    const onMarkerPresentationThreshold = () => {
      const current = mapRef.current;
      if (!current?.getLayer("unclustered")) return;
      const zoom = current.getZoom();
      const mode = mapMarkerPresentation(zoom);
      const presentationChanged = markerPresentationRef.current !== mode;
      if (presentationChanged) {
        markerPresentationRef.current = mode;
        syncMarkers(current);
      }
      if (showVectorStationMarkers(zoom)) {
        syncClusterMarkers(current);
      }
      if (!showDomPricePills(zoom) && markersRef.current.size > 0) {
        syncMarkers(current);
        flushLeavingPills(current);
      }
    };

    map.on("moveend", onMoveEndInternal);
    map.on("idle", onIdle);
    map.on("zoom", onMarkerPresentationThreshold);
    map.on("rotate", syncOrientation);
    map.on("pitch", syncOrientation);
    map.on("dragstart", onDragStart);
    return () => {
      map.off("moveend", onMoveEndInternal);
      map.off("idle", onIdle);
      map.off("zoom", onMarkerPresentationThreshold);
      map.off("rotate", syncOrientation);
      map.off("pitch", syncOrientation);
      map.off("dragstart", onDragStart);
    };
  }, [ready, styleEpoch, queueIdleLayerCommit]);

  if (failed) {
    return (
      <div
        className={cn(
          "flex h-full min-h-[240px] items-center justify-center rounded-2xl border bg-background px-4 text-center text-sm text-muted-foreground",
          className,
        )}
      >
        The map could not be loaded on this device. You can still browse the
        station list and open directions from each card.
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className={cn(
        "relative h-full min-h-[240px] overflow-hidden bg-background dark:bg-slate-950",
        className,
      )}
      data-testid="station-map"
    >
      <div ref={containerRef} className="h-full w-full" />
      {showCompass && !stationSheetOpen ? (
        <button
          type="button"
          data-testid="map-compass-reset"
          aria-label="Reset map to north"
          className="fuel-map-compass pointer-events-auto absolute right-3 z-[45] inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-sm"
          onClick={() => {
            const map = mapRef.current;
            if (!map) return;
            map.resetNorthPitch({ duration: 400 });
          }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="fuel-map-compass-needle h-5 w-5"
            style={{ transform: `rotate(${-bearing}deg)` }}
          >
            <polygon points="12,4 14.5,20 12,16.5 9.5,20" fill="#dc2626" />
            <polygon points="12,16.5 14.5,20 9.5,20" fill="#94a3b8" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
