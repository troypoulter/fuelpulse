export type MapPadding = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

export const MAP_CAMERA_PADDING_DESKTOP: MapPadding = {
  top: 132,
  bottom: 132,
  left: 12,
  right: 12,
};

const MIN_VISIBLE_MAP_PX = 96;
const SHEET_STATION_MARGIN_PX = 36;
export const MAP_TOP_CHROME_MARGIN_PX = 8;
export const MAP_PRICE_PILL_HEIGHT_PX = 32;

export function topChromeInsetPx(
  mapContainer: HTMLElement,
  marginPx = MAP_TOP_CHROME_MARGIN_PX,
): number {
  if (typeof document === "undefined") return 0;
  const chrome = document.querySelector("[data-testid=top-chrome]");
  if (!chrome) return 0;
  const mapRect = mapContainer.getBoundingClientRect();
  const inset = chrome.getBoundingClientRect().bottom - mapRect.top + marginPx;
  return Math.max(0, Math.ceil(inset));
}

export function sheetBottomInsetPx(
  mapContainer: HTMLElement,
  marginPx = MAP_TOP_CHROME_MARGIN_PX,
): number {
  if (typeof document === "undefined") return 0;
  const sheet = document.querySelector("[data-testid=app-sheet]");
  const sheetHeight =
    sheet && "offsetHeight" in sheet ? Number(sheet.offsetHeight) : 0;
  if (sheetHeight <= 0) return 0;
  const mapRect = mapContainer.getBoundingClientRect();
  const sheetTop = window.innerHeight - sheetHeight;
  return Math.max(0, Math.ceil(mapRect.bottom - sheetTop + marginPx));
}

export function effectiveMapPadding(
  base: MapPadding,
  mapContainer: HTMLElement,
  options?: { stationSheetOpen?: boolean },
): MapPadding {
  const top = Math.max(base.top, topChromeInsetPx(mapContainer));
  const sheetInset =
    options?.stationSheetOpen === true ? sheetBottomInsetPx(mapContainer) : 0;
  return {
    ...base,
    top,
    bottom: sheetInset > 0 ? sheetInset : base.bottom,
  };
}

function clampMapPadding(
  padding: MapPadding,
  width: number,
  height: number,
): MapPadding {
  const maxVertical = Math.max(0, height - MIN_VISIBLE_MAP_PX);
  const maxHorizontal = Math.max(0, width - MIN_VISIBLE_MAP_PX);
  let { top, bottom, left, right } = padding;
  const vertical = top + bottom;
  if (vertical > maxVertical && vertical > 0) {
    const scale = maxVertical / vertical;
    top = Math.floor(top * scale);
    bottom = Math.floor(bottom * scale);
  }
  const horizontal = left + right;
  if (horizontal > maxHorizontal && horizontal > 0) {
    const scale = maxHorizontal / horizontal;
    left = Math.floor(left * scale);
    right = Math.floor(right * scale);
  }
  return { top, bottom, left, right };
}

export function mapCameraPadding(
  viewport?: {
    width?: number;
    height?: number;
  },
  options?: { stationSheetOpen?: boolean },
): MapPadding {
  const width =
    viewport?.width ??
    (typeof window !== "undefined" ? window.innerWidth : 1024);
  const height =
    viewport?.height ??
    (typeof window !== "undefined" ? window.innerHeight : 800);
  const sheetOpen = options?.stationSheetOpen === true && width < 768;
  const padding =
    width >= 768
      ? MAP_CAMERA_PADDING_DESKTOP
      : sheetOpen
        ? {
            top: 100,
            bottom: Math.max(148, Math.round(height * 0.82)),
            left: 12,
            right: 12,
          }
        : {
            top: 132,
            bottom: Math.max(148, Math.round(height * 0.18)),
            left: 12,
            right: 12,
          };
  return clampMapPadding(padding, width, height);
}

export function paddingProjectionOffset(
  current: Partial<MapPadding> | null | undefined,
  next: MapPadding,
): { x: number; y: number } {
  return {
    x:
      (next.left - next.right - ((current?.left ?? 0) - (current?.right ?? 0))) /
      2,
    y:
      (next.top - next.bottom - ((current?.top ?? 0) - (current?.bottom ?? 0))) /
      2,
  };
}

export function mapPaddingEquals(
  current: Partial<MapPadding> | null | undefined,
  next: MapPadding,
): boolean {
  return (
    (current?.top ?? 0) === next.top &&
    (current?.bottom ?? 0) === next.bottom &&
    (current?.left ?? 0) === next.left &&
    (current?.right ?? 0) === next.right
  );
}

export function visibleMapRect(
  width: number,
  height: number,
  padding: MapPadding,
) {
  return {
    left: padding.left,
    top: padding.top,
    right: width - padding.right,
    bottom: height - padding.bottom,
  };
}

export function stationPointNeedsReveal(
  project: (lngLat: [number, number]) => { x: number; y: number },
  container: HTMLElement,
  padding: MapPadding,
  lng: number,
  lat: number,
  marginPx = SHEET_STATION_MARGIN_PX,
): boolean {
  const containerWidth = container.clientWidth;
  const containerHeight = container.clientHeight;
  const point = project([lng, lat]);
  const rect = visibleMapRect(containerWidth, containerHeight, padding);
  const minBottomY =
    topChromeInsetPx(container, marginPx) + MAP_PRICE_PILL_HEIGHT_PX;
  return (
    point.x < rect.left + marginPx ||
    point.x > rect.right - marginPx ||
    point.y < Math.max(rect.top + marginPx, minBottomY) ||
    point.y > rect.bottom - marginPx
  );
}

export function cameraCenterToRevealStation(
  map: {
    getCenter: () => { lng: number; lat: number };
    project: (lngLat: [number, number] | { lng: number; lat: number }) => {
      x: number;
      y: number;
    };
    unproject: (point: [number, number]) => { lng: number; lat: number };
    getContainer: () => HTMLElement;
    getPadding?: () => Partial<MapPadding>;
  },
  lng: number,
  lat: number,
  padding: MapPadding,
): { lng: number; lat: number } {
  const container = map.getContainer();
  const rect = visibleMapRect(
    container.clientWidth,
    container.clientHeight,
    padding,
  );
  const targetX = (rect.left + rect.right) / 2;
  const minBottomY =
    topChromeInsetPx(container, MAP_TOP_CHROME_MARGIN_PX) +
    MAP_PRICE_PILL_HEIGHT_PX;
  const targetY = Math.max(
    rect.top + (rect.bottom - rect.top) * 0.36,
    minBottomY,
  );
  const offset = map.getPadding
    ? paddingProjectionOffset(map.getPadding(), padding)
    : { x: 0, y: 0 };
  const project = (lngLat: [number, number] | { lng: number; lat: number }) => {
    const point = map.project(lngLat);
    return { x: point.x + offset.x, y: point.y + offset.y };
  };
  const stationScreen = project([lng, lat]);
  const deltaX = stationScreen.x - targetX;
  const deltaY = stationScreen.y - targetY;
  if (Math.hypot(deltaX, deltaY) < 10) {
    return map.getCenter();
  }
  const centerScreen = project(map.getCenter());
  const next = map.unproject([
    centerScreen.x + deltaX - offset.x,
    centerScreen.y + deltaY - offset.y,
  ]);
  return { lng: next.lng, lat: next.lat };
}

export function pinPriority(options: {
  selected?: boolean;
  cheapest?: boolean;
}): number {
  if (options.selected) return 3;
  if (options.cheapest) return 2;
  return 1;
}

export function pinZIndex(options: {
  selected?: boolean;
  cheapest?: boolean;
}): string {
  return String(pinPriority(options));
}

export function shouldReloadMapStyle(
  currentStyleUrl: string,
  nextStyleUrl: string,
): boolean {
  return currentStyleUrl !== nextStyleUrl;
}

export function shouldAnimateMapPadding(
  viewportWidth: number,
  bottomDelta: number,
): boolean {
  return viewportWidth < 768 && Math.abs(bottomDelta) >= 40;
}