import { lazy, Suspense } from "react";
import { ClientOnly } from "@tanstack/react-router";
import type { MapStation } from "./station-map";

const StationMap = lazy(() =>
  import("./station-map").then((module) => ({ default: module.StationMap })),
);

function MapFallback() {
  return (
    <div className="flex h-full min-h-[240px] items-center justify-center rounded-2xl border bg-slate-50 text-sm text-muted-foreground">
      Loading map…
    </div>
  );
}

export function StationMapPanel(props: {
  stations: MapStation[];
  origin: { lat: number; lng: number };
  lowestPrice: number;
  selectedId?: number | null;
  hoveredId?: number | null;
  onSelect?: (id: number) => void;
  onHover?: (id: number | null) => void;
  className?: string;
}) {
  return (
    <ClientOnly fallback={<MapFallback />}>
      <Suspense fallback={<MapFallback />}>
        <StationMap {...props} />
      </Suspense>
    </ClientOnly>
  );
}
