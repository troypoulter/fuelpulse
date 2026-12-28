import { describe, expect, it } from "vitest";
import {
  countOverlappingPairs,
  pickVisiblePillIds,
  rectsIntersect,
  visiblePillCandidates,
  type PillCollisionCandidate,
} from "../lib/map-pill-collision";

function pill(
  id: number,
  price: number,
  left: number,
  top = 0,
  width = 80,
  height = 30,
  extras?: Partial<PillCollisionCandidate>,
): PillCollisionCandidate {
  return {
    id,
    price,
    selected: false,
    hovered: false,
    rect: { left, top, right: left + width, bottom: top + height },
    ...extras,
  };
}

describe("map pill collision", () => {
  it("keeps non-overlapping pills visible", () => {
    const candidates = [pill(1, 190, 0), pill(2, 185, 100)];
    const visible = pickVisiblePillIds(candidates);
    expect([...visible].sort()).toEqual([1, 2]);
    expect(countOverlappingPairs(visiblePillCandidates(candidates))).toBe(0);
  });

  it("prefers selected then cheaper when boxes overlap", () => {
    const candidates = [
      pill(1, 200, 0, 0, 80, 30, { selected: true }),
      pill(2, 170, 10, 5),
    ];
    const visible = pickVisiblePillIds(candidates);
    expect(visible.has(1)).toBe(true);
    expect(visible.has(2)).toBe(false);
  });

  it("drops the pricier pill when neither is selected", () => {
    const candidates = [pill(1, 200, 0), pill(2, 170, 20)];
    const visible = pickVisiblePillIds(candidates);
    expect(visible.has(2)).toBe(true);
    expect(visible.has(1)).toBe(false);
  });

  it("counts touching pills as overlapping with the 4px clearance gap", () => {
    const a = pill(1, 177, 0, 0, 70, 30);
    const b = pill(2, 190, 65, 0, 70, 30);
    expect(rectsIntersect(a.rect, b.rect)).toBe(true);
    const visible = pickVisiblePillIds([a, b]);
    expect(visible.size).toBe(1);
    expect(countOverlappingPairs(visiblePillCandidates([a, b]))).toBe(0);
  });

  it("produces zero overlapping visible pairs in a chain", () => {
    const candidates = [
      pill(1, 190, 0),
      pill(2, 188, 40),
      pill(3, 186, 80),
    ];
    const shown = visiblePillCandidates(candidates);
    expect(shown.length).toBeGreaterThan(0);
    expect(countOverlappingPairs(shown)).toBe(0);
  });
});