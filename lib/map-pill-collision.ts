/** Minimum clear space between pill boxes (screen px). */
export const PILL_COLLISION_GAP_PX = 4;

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

function collisionRank(candidate: PillCollisionCandidate): number {
  let score = 0;
  if (candidate.selected) score += 1_000_000;
  if (candidate.hovered) score += 500_000;
  score += Math.max(0, 500_000 - Math.round(candidate.price));
  return score;
}

/** Greedy layout: highest-priority pills first; later pills drop if they intersect a kept pill. */
export function pickVisiblePillIds(
  candidates: PillCollisionCandidate[],
): Set<number> {
  const sorted = [...candidates].sort(
    (a, b) => collisionRank(b) - collisionRank(a),
  );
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