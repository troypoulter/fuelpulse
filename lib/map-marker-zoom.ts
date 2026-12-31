/** Zoom at which DOM price pills replace vector station dots and labels. */
export const MAP_PILL_ZOOM = 11;

/** Below pill zoom, hide price text labels when zoomed out further (GPU dots still render). */
export const MAP_LABEL_MIN_ZOOM = 8;

export function showDomPricePills(zoom: number): boolean {
  return zoom >= MAP_PILL_ZOOM;
}

export function showStationPriceLabels(zoom: number): boolean {
  return zoom >= MAP_LABEL_MIN_ZOOM && zoom < MAP_PILL_ZOOM;
}

export function showVectorStationMarkers(zoom: number): boolean {
  return zoom < MAP_PILL_ZOOM;
}

export type MapMarkerPresentation = "vector" | "pill";

export function mapMarkerPresentation(zoom: number): MapMarkerPresentation {
  return showDomPricePills(zoom) ? "pill" : "vector";
}

export function stationsInMapBounds<T extends { latitude: number; longitude: number }>(
  stations: T[],
  bounds: { contains: (lngLat: [number, number]) => boolean },
): T[] {
  return stations.filter((station) => bounds.contains([station.longitude, station.latitude]));
}

export function pickDomPillStations<T extends { id: number; price: number }>(
  stations: T[],
  options: { max: number; selectedId?: number | null; cheapestId?: number | null },
): T[] {
  return [...stations]
    .sort((left, right) => {
      if (left.id === options.selectedId) return -1;
      if (right.id === options.selectedId) return 1;
      if (left.id === options.cheapestId) return -1;
      if (right.id === options.cheapestId) return 1;
      if (left.price !== right.price) return left.price - right.price;
      return left.id - right.id;
    })
    .slice(0, Math.max(0, options.max));
}

export function viewportCheapestStationId(
  stations: { id: number; price: number }[],
): number | null {
  let best: { id: number; price: number } | null = null;
  for (const station of stations) {
    if (!Number.isFinite(station.price)) continue;
    if (
      !best ||
      station.price < best.price ||
      (station.price === best.price && station.id < best.id)
    ) {
      best = station;
    }
  }
  return best?.id ?? null;
}
