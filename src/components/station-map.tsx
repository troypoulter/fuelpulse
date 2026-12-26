import { useEffect, useRef, useState } from "react";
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
import { quartileTone } from "@/lib/search-local";
import { brandLogoSrc, resolveBrandId } from "@/lib/brands";

setWorkerUrl(maplibreWorkerUrl);

const MAP_STYLE_LIGHT = "https://tiles.openfreemap.org/styles/positron";
const MAP_STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
const PILL_ZOOM = 12;
const MAX_DOM_MARKERS = 80;

export type MapStation = StationWithPricesAndDistance & {
  price: number;
  upgrade?: "98" | "U91" | null;
};

function createPriceMarker(
  price: number,
  tone: "cheap" | "mid" | "high",
  selected: boolean,
  brand: string,
  name: string,
  upgrade?: "98" | "U91" | null,
) {
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute(
    "aria-label",
    upgrade ? `${name} ${price.toFixed(1)}c, cheaper upgrade` : `${name} ${price.toFixed(1)}c`,
  );
  el.dataset.stationName = name;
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
  if (upgrade) {
    const badge = document.createElement("span");
    badge.className = "fuel-price-pill-upgrade";
    badge.dataset.testid = "octane-upgrade";
    badge.textContent = upgrade;
    el.append(badge);
  }
  return el;
}

function toGeoJson(stations: MapStation[], prices: number[]) {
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
        tone: quartileTone(station.price, prices),
      },
    })),
  };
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
  const markersRef = useRef<Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  const onHoverRef = useRef(onHover);
  const onMoveEndRef = useRef(onMoveEnd);
  const originRef = useRef(origin);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelect;
    onHoverRef.current = onHover;
    onMoveEndRef.current = onMoveEnd;
    originRef.current = origin;
  }, [onHover, onMoveEnd, onSelect, origin]);

  useEffect(() => {
    if (!containerRef.current || failed) return;

    let cancelled = false;
    let map: MapLibreMap | undefined;

    if (typeof window === "undefined" || !window.WebGLRenderingContext) {
      setFailed(true);
      return;
    }

    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: dark ? MAP_STYLE_DARK : MAP_STYLE_LIGHT,
        center: [originRef.current.lng, originRef.current.lat],
        zoom: initialZoom,
        attributionControl: { compact: true },
      });
      if (window.matchMedia("(min-width: 768px)").matches) {
        map.addControl(new NavigationControl({ showCompass: false }), "bottom-left");
      }
      map.setPadding({
        top: 148,
        bottom: 196,
        left: 12,
        right: window.matchMedia("(min-width: 768px)").matches ? 420 : 12,
      });
      mapRef.current = map;

      map.on("load", () => {
        if (cancelled || !map) return;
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
                  coordinates: [originRef.current.lng, originRef.current.lat],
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

        map.on("click", "clusters", (event: MapLayerMouseEvent) => {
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

        map.on("click", "unclustered", (event: MapLayerMouseEvent) => {
          const id = Number(event.features?.[0]?.properties?.id);
          if (Number.isFinite(id)) onSelectRef.current?.(id);
        });

        setReady(true);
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
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
  }, [dark, failed, initialZoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (fitBounds) {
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
    map.easeTo({ center: [origin.lng, origin.lat], duration: 400 });
  }, [fitBounds, fitKey, origin.lat, origin.lng, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    const prices = stations.map((station) => station.price);
    const source = map.getSource("stations") as GeoJSONSource | undefined;
    source?.setData(toGeoJson(stations, prices));
    const originSource = map.getSource("origin") as GeoJSONSource | undefined;
    originSource?.setData({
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
    });

    const syncMarkers = () => {
      const zoom = map.getZoom();
      const bounds = map.getBounds();
      onMoveEndRef.current?.({
        lat: map.getCenter().lat,
        lng: map.getCenter().lng,
        zoom,
        bounds: {
          minLat: bounds.getSouth(),
          maxLat: bounds.getNorth(),
          minLng: bounds.getWest(),
          maxLng: bounds.getEast(),
        },
      });

      if (!map.isStyleLoaded() || !map.getLayer("unclustered")) return;

      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];

      if (zoom < PILL_ZOOM) {
        map.setLayoutProperty("unclustered", "visibility", "visible");
        return;
      }

      map.setLayoutProperty("unclustered", "visibility", "none");
      const visible = stations
        .filter((station) => bounds.contains([station.longitude, station.latitude]))
        .slice(0, MAX_DOM_MARKERS);

      for (const station of visible) {
        const selected = station.id === selectedId || station.id === hoveredId;
        const tone = quartileTone(station.price, prices);
        const element = createPriceMarker(
          station.price,
          tone,
          selected,
          station.brand,
          station.name,
          station.upgrade,
        );
        element.addEventListener("click", (event) => {
          event.stopPropagation();
          onSelectRef.current?.(station.id);
        });
        element.addEventListener("mouseenter", () => onHoverRef.current?.(station.id));
        element.addEventListener("mouseleave", () => onHoverRef.current?.(null));
        markersRef.current.push(
          new Marker({ element, anchor: "bottom" })
            .setLngLat([station.longitude, station.latitude])
            .addTo(map),
        );
      }
    };

    syncMarkers();
    map.on("moveend", syncMarkers);
    map.on("zoomend", syncMarkers);
    return () => {
      map.off("moveend", syncMarkers);
      map.off("zoomend", syncMarkers);
    };
  }, [
    stations,
    origin.lat,
    origin.lng,
    selectedId,
    hoveredId,
    ready,
  ]);

  if (failed) {
    return (
      <div
        className={cn(
          "flex h-full min-h-[240px] items-center justify-center rounded-2xl border bg-slate-50 px-4 text-center text-sm text-muted-foreground",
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
      className={cn("h-full min-h-[240px] overflow-hidden", className)}
    />
  );
}
