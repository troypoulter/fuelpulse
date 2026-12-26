import { useEffect, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  Marker,
  LngLatBounds,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { StationWithPricesAndDistance } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

setWorkerUrl(maplibreWorkerUrl);

const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

export type MapStation = StationWithPricesAndDistance & {
  price: number;
};

function priceTone(price: number, lowestPrice: number): "cheap" | "mid" | "high" {
  if (price <= lowestPrice + 2) return "cheap";
  if (price <= lowestPrice + 8) return "mid";
  return "high";
}

function createPriceMarker(price: number, tone: "cheap" | "mid" | "high", selected: boolean) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = cn(
    "fuel-price-pill",
    tone === "cheap" && "fuel-price-pill-cheap",
    tone === "mid" && "fuel-price-pill-mid",
    tone === "high" && "fuel-price-pill-high",
    selected && "fuel-price-pill-selected",
  );
  el.textContent = `${price.toFixed(1)}c`;
  return el;
}

function createOriginMarker() {
  const el = document.createElement("div");
  el.className = "fuel-origin-marker";
  el.setAttribute("aria-hidden", "true");
  return el;
}

export function StationMap({
  stations,
  origin,
  lowestPrice,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  className,
}: {
  stations: MapStation[];
  origin: { lat: number; lng: number };
  lowestPrice: number;
  selectedId?: number | null;
  hoveredId?: number | null;
  onSelect?: (id: number) => void;
  onHover?: (id: number | null) => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const originMarkerRef = useRef<Marker | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current || failed) {
      return;
    }

    let cancelled = false;
    let map: MapLibreMap | undefined;
    let loaded = false;

    if (typeof window === "undefined" || !window.WebGLRenderingContext) {
      setFailed(true);
      return;
    }

    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: MAP_STYLE,
        center: [origin.lng, origin.lat],
        zoom: 12,
        attributionControl: { compact: true },
      });
      map.addControl(new NavigationControl({ showCompass: false }), "top-right");
      mapRef.current = map;

      map.on("load", () => {
        loaded = true;
      });
      map.on("error", (event) => {
        const message =
          event && typeof event === "object" && "error" in event
            ? String((event as { error?: { message?: string } }).error?.message ?? "")
            : "";
        if (!cancelled && !loaded && /worker|webgl|failed to initialize/i.test(message)) {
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
      originMarkerRef.current?.remove();
      originMarkerRef.current = null;
      map?.remove();
      mapRef.current = null;
    };
  }, [failed, origin.lat, origin.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || failed) {
      return;
    }

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];
    originMarkerRef.current?.remove();

    originMarkerRef.current = new Marker({
      element: createOriginMarker(),
      anchor: "center",
    })
      .setLngLat([origin.lng, origin.lat])
      .addTo(map);

    const bounds = new LngLatBounds(
      [origin.lng, origin.lat],
      [origin.lng, origin.lat],
    );

    for (const station of stations) {
      const selected = station.id === selectedId || station.id === hoveredId;
      const tone = priceTone(station.price, lowestPrice);
      const element = createPriceMarker(station.price, tone, selected);
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        onSelect?.(station.id);
      });
      element.addEventListener("mouseenter", () => onHover?.(station.id));
      element.addEventListener("mouseleave", () => onHover?.(null));

      const marker = new Marker({ element, anchor: "bottom" })
        .setLngLat([station.longitude, station.latitude])
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([station.longitude, station.latitude]);
    }

    if (stations.length > 0) {
      map.fitBounds(bounds, { padding: 56, maxZoom: 14, duration: 400 });
    } else {
      map.easeTo({ center: [origin.lng, origin.lat], zoom: 12, duration: 300 });
    }
  }, [
    stations,
    origin.lat,
    origin.lng,
    lowestPrice,
    selectedId,
    hoveredId,
    onSelect,
    onHover,
    failed,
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
      className={cn("h-full min-h-[240px] overflow-hidden rounded-2xl", className)}
    />
  );
}
