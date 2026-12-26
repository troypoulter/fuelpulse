import { useCallback, useEffect, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { priceToneThresholds, toneFromThresholds } from "@/lib/search-local";
import { brandLogoSrc, resolveBrandId } from "@/lib/brands";

setWorkerUrl(maplibreWorkerUrl);

const MAP_STYLE_LIGHT = "https://tiles.openfreemap.org/styles/positron";
const MAP_STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
const PILL_ZOOM = 12;
const MAX_DOM_MARKERS = 80;
const MAP_PADDING = { top: 132, bottom: 168, left: 12, right: 12 };

export type MapStation = StationWithPricesAndDistance & {
  price: number;
  upgrade?: "98" | "U91" | null;
};

type MarkerRecord = {
  marker: Marker;
  element: HTMLButtonElement;
  price: number;
  tone: "cheap" | "mid" | "high";
  selected: boolean;
  brand: string;
  name: string;
};

type MapCamera = {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
};

function applyMarkerChrome(
  record: MarkerRecord,
  price: number,
  tone: "cheap" | "mid" | "high",
  selected: boolean,
  brand: string,
  name: string,
) {
  const { element } = record;
  if (record.price !== price) {
    const label = element.querySelector(".fuel-price-pill-price");
    if (label) label.textContent = `${price.toFixed(1)}c`;
    element.dataset.price = price.toFixed(1);
    element.setAttribute("aria-label", `${name} ${price.toFixed(1)}c`);
    record.price = price;
  }
  if (record.tone !== tone || record.selected !== selected) {
    element.className = cn(
      "fuel-price-pill",
      tone === "cheap" && "fuel-price-pill-cheap",
      tone === "mid" && "fuel-price-pill-mid",
      tone === "high" && "fuel-price-pill-high",
      selected && "fuel-price-pill-selected",
    );
    record.tone = tone;
    record.selected = selected;
  }
  if (record.brand !== brand || record.name !== name) {
    const img = element.querySelector("img");
    if (img) img.src = brandLogoSrc(brand, name);
    const logo = element.querySelector(".fuel-price-pill-logo");
    if (logo instanceof HTMLElement) logo.dataset.brandLogo = resolveBrandId(brand, name);
    element.dataset.stationName = name;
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
) {
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute("aria-label", `${name} ${price.toFixed(1)}c`);
  el.dataset.stationName = name;
  el.dataset.price = price.toFixed(1);
  el.className = cn(
    "fuel-price-pill",
    tone === "cheap" && "fuel-price-pill-cheap",
    tone === "mid" && "fuel-price-pill-mid",
    tone === "high" && "fuel-price-pill-high",
    selected && "fuel-price-pill-selected",
  );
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
) {
  return {
    type: "FeatureCollection" as const,
    features: stations.map((station) => ({
      type: "Feature" as const,
      geometry: {
        type: "Point" as const,
        coordinates: [station.longitude, station.latitude],
      },
      properties: {
        id: station.id,
        price: station.price,
        tone: toneFromThresholds(station.price, thresholds),
      },
    })),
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

function installStationOverlays(
  map: MapLibreMap,
  dark: boolean,
  origin: { lat: number; lng: number },
) {
  if (map.getSource("stations")) return;

  map.addSource("stations", {
    type: "geojson",
    data: { type: "FeatureCollection", features: [] },
    cluster: true,
    clusterRadius: 56,
    clusterMaxZoom: PILL_ZOOM - 1,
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
    filter: ["has", "point_count"],
    paint: {
      "circle-color": [
        "step",
        ["get", "point_count"],
        "#059669",
        12,
        "#475569",
        40,
        "#d97706",
      ],
      "circle-radius": ["step", ["get", "point_count"], 22, 12, 26, 40, 32],
      "circle-stroke-width": 2,
      "circle-stroke-color": "#ffffff",
    },
  });

  map.addLayer({
    id: "cluster-count",
    type: "symbol",
    source: "stations",
    filter: ["has", "point_count"],
    layout: {
      "text-field": [
        "format",
        ["to-string", ["get", "point_count"]],
        {},
        "\n",
        {},
        [
          "concat",
          ["to-string", ["round", ["get", "minPrice"]]],
          "c",
        ],
        {},
      ],
      "text-size": 10,
      "text-line-height": 1.05,
      "text-anchor": "center",
      "text-justify": "center",
      "text-offset": [0, 0],
      "text-allow-overlap": true,
      "text-ignore-placement": true,
      "text-padding": 0,
    },
    paint: { "text-color": "#ffffff" },
  });

  map.addLayer({
    id: "unclustered",
    type: "circle",
    source: "stations",
    filter: ["!", ["has", "point_count"]],
    maxzoom: PILL_ZOOM,
    paint: {
      "circle-radius": 7,
      "circle-color": [
        "match",
        ["get", "tone"],
        "cheap",
        "#059669",
        "high",
        "#d97706",
        "#475569",
      ],
      "circle-stroke-width": 2,
      "circle-stroke-color": "#ffffff",
    },
  });
}

export function StationMap({
  stations,
  origin,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  onMoveEnd,
  className,
  initialZoom = 13,
  dark = false,
  fitBounds = null,
  fitKey = 0,
}: {
  stations: MapStation[];
  origin: { lat: number; lng: number };
  lowestPrice?: number;
  selectedId?: number | null;
  hoveredId?: number | null;
  onSelect?: (id: number) => void;
  onHover?: (id: number | null) => void;
  onMoveEnd?: (view: {
    lat: number;
    lng: number;
    zoom: number;
    bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  }) => void;
  className?: string;
  initialZoom?: number;
  dark?: boolean;
  fitBounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number } | null;
  fitKey?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Map<number, MarkerRecord>>(new Map());
  const stationsRef = useRef(stations);
  const selectedIdRef = useRef(selectedId);
  const hoveredIdRef = useRef(hoveredId);
  const onSelectRef = useRef(onSelect);
  const onHoverRef = useRef(onHover);
  const onMoveEndRef = useRef(onMoveEnd);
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
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [styleEpoch, setStyleEpoch] = useState(0);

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
    hoveredIdRef.current = hoveredId;
    onSelectRef.current = onSelect;
    onHoverRef.current = onHover;
    onMoveEndRef.current = onMoveEnd;
    originRef.current = origin;
    darkRef.current = resolvedDark;
  }, [resolvedDark, hoveredId, onHover, onMoveEnd, onSelect, origin, selectedId, stations]);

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

  const syncMarkers = (map: MapLibreMap) => {
    if (!map.getLayer("unclustered")) return;

    const currentStations = stationsRef.current;
    const prices = currentStations.map((station) => station.price);
    const thresholds = priceToneThresholds(prices);
    const zoom = map.getZoom();
    const bounds = map.getBounds();
    const existing = markersRef.current;

    if (zoom < PILL_ZOOM) {
      map.setLayoutProperty("unclustered", "visibility", "visible");
      for (const record of existing.values()) record.marker.remove();
      existing.clear();
      return;
    }

    map.setLayoutProperty("unclustered", "visibility", "none");
    const visible = currentStations
      .filter((station) => bounds.contains([station.longitude, station.latitude]))
      .slice(0, MAX_DOM_MARKERS);
    const visibleIds = new Set(visible.map((station) => station.id));

    for (const [id, record] of existing) {
      if (!visibleIds.has(id)) {
        record.marker.remove();
        existing.delete(id);
      }
    }

    for (const station of visible) {
      const selected =
        station.id === selectedIdRef.current || station.id === hoveredIdRef.current;
      const tone = toneFromThresholds(station.price, thresholds);
      const current = existing.get(station.id);
      if (current) {
        applyMarkerChrome(
          current,
          station.price,
          tone,
          selected,
          station.brand,
          station.name,
        );
        current.marker.setLngLat([station.longitude, station.latitude]);
        continue;
      }

      const element = createPriceMarker(
        station.price,
        tone,
        selected,
        station.brand,
        station.name,
      );
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        onSelectRef.current?.(station.id);
      });
      element.addEventListener("mouseenter", () => onHoverRef.current?.(station.id));
      element.addEventListener("mouseleave", () => onHoverRef.current?.(null));
      const marker = new Marker({ element, anchor: "bottom" })
        .setLngLat([station.longitude, station.latitude])
        .addTo(map);
      existing.set(station.id, {
        marker,
        element,
        price: station.price,
        tone,
        selected,
        brand: station.brand,
        name: station.name,
      });
    }
  };

  const refreshStationData = useCallback((map: MapLibreMap) => {
    const prices = stationsRef.current.map((station) => station.price);
    const thresholds = priceToneThresholds(prices);
    const source = map.getSource("stations") as GeoJSONSource | undefined;
    source?.setData(toGeoJson(stationsRef.current, thresholds));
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
    syncMarkers(map);
  }, []);

  useEffect(() => {
    if (!containerRef.current || failed) return;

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
        const source = currentMap?.getSource("stations") as GeoJSONSource | undefined;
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
    };

    try {
      const camera = cameraRef.current;
      map = new MapLibreMap({
        container: containerRef.current,
        style: mapStyleUrl(darkRef.current),
        center: camera?.center ?? [originRef.current.lng, originRef.current.lat],
        zoom: camera?.zoom ?? initialZoom,
        bearing: camera?.bearing ?? 0,
        pitch: camera?.pitch ?? 0,
        attributionControl: { compact: true },
      });
      styleUrlRef.current = mapStyleUrl(darkRef.current);
      if (window.matchMedia("(min-width: 768px)").matches) {
        map.addControl(new NavigationControl({ showCompass: false }), "bottom-left");
      }
      map.setPadding(MAP_PADDING);
      mapRef.current = map;
      (containerRef.current as HTMLDivElement & { __fuelMap?: MapLibreMap }).__fuelMap =
        map;

      map.on("load", () => {
        if (cancelled || !map) return;
        installStationOverlays(map, darkRef.current, originRef.current);
        bindLayerClicks(map);
        restoreCamera(map, cameraRef.current);
        setReady(true);
        emitViewport(map);
        refreshStationData(map);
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
      if (map) cameraRef.current = readCamera(map);
      for (const record of markers.values()) record.marker.remove();
      markers.clear();
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, [failed, initialZoom, refreshStationData]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const nextStyle = mapStyleUrl(resolvedDark);
    if (styleUrlRef.current === nextStyle) return;

    const camera = readCamera(map);
    cameraRef.current = camera;
    styleUrlRef.current = nextStyle;
    map.setStyle(nextStyle);

    const onStyleLoad = () => {
      const current = mapRef.current;
      if (!current) return;
      installStationOverlays(current, resolvedDark, originRef.current);
      restoreCamera(current, cameraRef.current);
      current.setPadding(MAP_PADDING);
      refreshStationData(current);
      emitViewport(current);
      setStyleEpoch((value) => value + 1);
    };

    map.once("style.load", onStyleLoad);
    return () => {
      map.off("style.load", onStyleLoad);
    };
  }, [resolvedDark, ready, refreshStationData]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (fitBounds) {
      if (appliedFitKeyRef.current === fitKey) return;
      appliedFitKeyRef.current = fitKey;
      map.fitBounds(
        [
          [fitBounds.minLng, fitBounds.minLat],
          [fitBounds.maxLng, fitBounds.maxLat],
        ],
        {
          duration: 400,
          maxZoom: 14,
        },
      );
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
    map.easeTo({ center: [origin.lng, origin.lat], duration: 400 });
  }, [fitBounds, fitKey, origin.lat, origin.lng, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    refreshStationData(map);

    const refresh = () => {
      const current = mapRef.current;
      if (!current) return;
      syncMarkers(current);
    };
    const onMoveEndInternal = () => {
      const current = mapRef.current;
      if (!current) return;
      emitViewport(current);
      syncMarkers(current);
    };

    map.on("moveend", onMoveEndInternal);
    map.on("zoomend", refresh);
    map.on("idle", refresh);
    return () => {
      map.off("moveend", onMoveEndInternal);
      map.off("zoomend", refresh);
      map.off("idle", refresh);
    };
  }, [stations, origin.lat, origin.lng, selectedId, hoveredId, ready, styleEpoch, refreshStationData]);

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
      ref={containerRef}
      className={cn(
        "h-full min-h-[240px] overflow-hidden bg-background dark:bg-slate-950",
        resolvedDark && "bg-slate-950",
        className,
      )}
      data-testid="station-map"
    />
  );
}
