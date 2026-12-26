export type MapPadding = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

export const MAP_CAMERA_PADDING_DESKTOP: MapPadding = {
  top: 132,
  bottom: 168,
  left: 12,
  right: 12,
};

export function mapCameraPadding(viewport?: {
  width?: number;
  height?: number;
}): MapPadding {
  const width =
    viewport?.width ??
    (typeof window !== "undefined" ? window.innerWidth : 1024);
  const height =
    viewport?.height ??
    (typeof window !== "undefined" ? window.innerHeight : 800);
  if (width >= 768) return MAP_CAMERA_PADDING_DESKTOP;

  return {
    top: 132,
    bottom: Math.max(236, Math.round(height * 0.3)),
    left: 12,
    right: 12,
  };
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
