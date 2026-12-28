/** Zoom at which DOM price pills replace vector/cluster markers. */
export const MAP_PILL_ZOOM = 11;

/**
 * Keep clustering enabled well above pill zoom so MapLibre never enters the broken
 * “unclustered above clusterMaxZoom” band; layer zoom filters hide clusters instead.
 */
export const MAP_CLUSTER_MAX_ZOOM = 16;

export function showDomPricePills(zoom: number): boolean {
  return zoom >= MAP_PILL_ZOOM;
}

export function showVectorStationMarkers(zoom: number): boolean {
  return zoom < MAP_PILL_ZOOM;
}

export type MapMarkerPresentation = "vector" | "pill";

export function mapMarkerPresentation(zoom: number): MapMarkerPresentation {
  return showDomPricePills(zoom) ? "pill" : "vector";
}
