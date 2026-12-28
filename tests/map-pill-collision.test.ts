import { describe, expect, it } from "vitest";
import {
  countOverlappingPairs,
  pickVisiblePillIds,
  resolvePillDisplayModes,
  visiblePillCandidates,
  type PillCollisionCandidate,
} from "../lib/map-pill-collision";

function pill(
  id: number,
  price: number,
  left: number,
  extras?: Partial<PillCollisionCandidate>,
): PillCollisionCandidate {
  return {
    id,
    price,
    selected: false,
    hovered: false,
    rect: { left, top: 0, right: left + 82, bottom: 30 },
    ...extras,
  };
}

describe("map pill collision", () => {
  it("keeps the cheaper pill full and marks the overlap as a dot", () => {
    const candidates = [pill(2, 200, 0), pill(1, 170, 10)];
    const visible = pickVisiblePillIds(candidates);
    expect(visible.has(1)).toBe(true);
    expect(visible.has(2)).toBe(false);
    const modes = resolvePillDisplayModes(candidates, new Map(), 1);
    expect(modes.get(1)).toBe("full");
    expect(modes.get(2)).toBe("dot");
  });

  it("uses station id when prices match", () => {
    const visible = pickVisiblePillIds([pill(5, 180, 0), pill(3, 180, 10)]);
    expect(visible.has(3)).toBe(true);
    expect(visible.has(5)).toBe(false);
  });

  it("holds a full pill across a tiny zoom change", () => {
    const candidates = [pill(1, 170, 0), pill(2, 200, 20)];
    const previous = new Map<number, "full" | "dot">([[2, "full"]]);
    expect(resolvePillDisplayModes(candidates, previous, 0.05).get(2)).toBe("full");
    expect(resolvePillDisplayModes(candidates, previous, 0.25).get(2)).toBe("dot");
  });

  it("leaves no overlapping full pills", () => {
    const shown = visiblePillCandidates([
      pill(1, 190, 0),
      pill(2, 188, 40),
      pill(3, 186, 80),
    ]);
    expect(shown.length).toBeGreaterThan(0);
    expect(countOverlappingPairs(shown)).toBe(0);
  });
});
