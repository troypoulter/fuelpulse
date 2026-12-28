export const PILL_COLLISION_GAP_PX = 4;
export const PILL_LAYOUT_WIDTH = 82;
export const PILL_LAYOUT_HEIGHT = 30;
export const PILL_DOT_SIZE = 12;
export const PILL_MODE_HYSTERESIS_ZOOM = 0.2;

export type PillDisplayMode = "full" | "dot";

export type ScreenRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type PillCollisionCandidate = {
  id: number;
  price: number;
  selected: boolean;
  hovered: boolean;
  rect: ScreenRect;
};

export function rectsIntersect(
  a: ScreenRect,
  b: ScreenRect,
  gap = PILL_COLLISION_GAP_PX,
): boolean {
  return !(
    a.right <= b.left + gap ||
    a.left >= b.right - gap ||
    a.bottom <= b.top + gap ||
    a.top >= b.bottom - gap
  );
}

export function pillScreenRect(
  point: { x: number; y: number },
  mode: PillDisplayMode,
): ScreenRect {
  if (mode === "dot") {
    const half = PILL_DOT_SIZE / 2;
    return {
      left: point.x - half,
      top: point.y - half,
      right: point.x + half,
      bottom: point.y + half,
    };
  }
  return {
    left: point.x - PILL_LAYOUT_WIDTH / 2,
    top: point.y - PILL_LAYOUT_HEIGHT,
    right: point.x + PILL_LAYOUT_WIDTH / 2,
    bottom: point.y,
  };
}

export function compareCollisionPriority(
  a: PillCollisionCandidate,
  b: PillCollisionCandidate,
): number {
  if (a.selected !== b.selected) return a.selected ? -1 : 1;
  if (a.hovered !== b.hovered) return a.hovered ? -1 : 1;
  if (a.price !== b.price) return a.price - b.price;
  return a.id - b.id;
}

export function pickVisiblePillIds(
  candidates: PillCollisionCandidate[],
): Set<number> {
  const sorted = [...candidates].sort(compareCollisionPriority);
  const kept: PillCollisionCandidate[] = [];
  const visible = new Set<number>();
  for (const candidate of sorted) {
    if (kept.every((other) => !rectsIntersect(candidate.rect, other.rect))) {
      kept.push(candidate);
      visible.add(candidate.id);
    }
  }
  return visible;
}

export function resolvePillDisplayModes(
  candidates: PillCollisionCandidate[],
  previousModes: ReadonlyMap<number, PillDisplayMode>,
  zoomDelta: number,
): Map<number, PillDisplayMode> {
  const fullIds = pickVisiblePillIds(candidates);
  const holdPrevious = Math.abs(zoomDelta) < PILL_MODE_HYSTERESIS_ZOOM;
  const modes = new Map<number, PillDisplayMode>();
  for (const candidate of candidates) {
    if (fullIds.has(candidate.id)) {
      modes.set(candidate.id, "full");
      continue;
    }
    if (holdPrevious && previousModes.get(candidate.id) === "full") {
      modes.set(candidate.id, "full");
      continue;
    }
    modes.set(candidate.id, "dot");
  }
  return modes;
}

export function countOverlappingPairs(candidates: PillCollisionCandidate[]): number {
  let pairs = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    for (let j = i + 1; j < candidates.length; j += 1) {
      if (rectsIntersect(candidates[i]!.rect, candidates[j]!.rect)) pairs += 1;
    }
  }
  return pairs;
}

export function visiblePillCandidates(
  candidates: PillCollisionCandidate[],
): PillCollisionCandidate[] {
  const visible = pickVisiblePillIds(candidates);
  return candidates.filter((row) => visible.has(row.id));
}
