import { lazy, Suspense } from "react";
import { ClientOnly } from "@tanstack/react-router";
import type { MapStation } from "./station-map";

const StationMap = lazy(() =>
  import("./station-map").then((module) => ({ default: module.StationMap })),
);

function MapFallback() {
  return (
    <div className="flex h-full min-h-[240px] items-center justify-center bg-background text-sm text-muted-foreground">
      Loading map…
    </div>
  );
}

export function StationMapPanel(props: {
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
  const documentDark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");
  const dark = Boolean(props.dark) || documentDark;

  return (
    <ClientOnly fallback={<MapFallback />}>
      <Suspense fallback={<MapFallback />}>
        <StationMap {...props} dark={dark} />
      </Suspense>
    </ClientOnly>
  );
}
