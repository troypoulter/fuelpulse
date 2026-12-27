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
