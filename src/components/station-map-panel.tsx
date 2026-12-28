import { lazy, Suspense, useEffect, useState } from "react";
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

function useDocumentDarkMode(explicitDark?: boolean): boolean {
  const [documentDark, setDocumentDark] = useState(
    () =>
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark"),
  );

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

  return Boolean(explicitDark) || documentDark;
}

export function StationMapPanel(props: {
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
  const dark = useDocumentDarkMode(props.dark);

  return (
    <ClientOnly fallback={<MapFallback />}>
      <Suspense fallback={<MapFallback />}>
        <StationMap {...props} dark={dark} />
      </Suspense>
    </ClientOnly>
  );
}
