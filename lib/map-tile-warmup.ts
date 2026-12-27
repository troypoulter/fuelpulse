import type { Map as MapLibreMap } from "maplibre-gl";
import { saveDataEnabled } from "./snapshot-client";

let planetTileTemplate: string | null = null;
const warmedAtZoom = new Set<number>();

function lngLatToTile(lng: number, lat: number, z: number) {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return { x, y };
}

async function tileUrl(z: number, x: number, y: number) {
  if (!planetTileTemplate) {
    const response = await fetch("https://tiles.openfreemap.org/planet");
    if (!response.ok) return null;
    const json = (await response.json()) as { tiles?: string[] };
    planetTileTemplate = json.tiles?.[0] ?? null;
  }
  if (!planetTileTemplate) return null;
  return planetTileTemplate
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y));
}

export function scheduleNeighborZoomTileWarmup(map: MapLibreMap) {
  if (typeof window === "undefined" || saveDataEnabled()) return;
  const z = Math.round(map.getZoom());
  if (warmedAtZoom.has(z)) return;
  warmedAtZoom.add(z);
  if (map.isMoving() || map.isZooming()) return;
  const idle = (
    window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }
  ).requestIdleCallback;
  const run = () => {
    const center = map.getCenter();
    const z = Math.round(map.getZoom());
    const { x, y } = lngLatToTile(center.lng, center.lat, z);
    const targets = [
      { z: z - 1, x: Math.floor(x / 2), y: Math.floor(y / 2) },
      { z: z + 1, x: x * 2, y: y * 2 },
    ];
    for (const target of targets) {
      if (target.z < 4 || target.z > 17) continue;
      void tileUrl(target.z, target.x, target.y)
        .then((url) => (url ? fetch(url, { mode: "cors", credentials: "omit" }) : null))
        .catch(() => undefined);
    }
  };
  if (idle) idle(run, { timeout: 2500 });
  else window.setTimeout(run, 1200);
}