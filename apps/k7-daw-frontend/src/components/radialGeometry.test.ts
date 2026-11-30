// The ring's geometry: where a wedge's icon sits, how the centre is kept on screen, and how the arrows walk round the slots.

import { describe, expect, it } from "vitest";
import { clampCentre, iconAt, nextSlot, RING_1 } from "./radialGeometry";

describe("radialGeometry", () => {
  it("puts slot 0 at the top and the next one clockwise", () => {
    const top = iconAt(0, RING_1);
    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeLessThan(0);
    const east = iconAt(2, RING_1);
    expect(east.x).toBeGreaterThan(0);
    expect(east.y).toBeCloseTo(0);
  });

  it("keeps the ring inside the viewport, and centres it on a screen too small for it", () => {
    const v = { w: 800, h: 600 };
    expect(clampCentre(400, 300, 112, v)).toEqual({ x: 400, y: 300 });
    expect(clampCentre(0, 0, 112, v)).toEqual({ x: 120, y: 120 });
    expect(clampCentre(800, 600, 112, v)).toEqual({ x: 680, y: 480 });
    expect(clampCentre(10, 10, 112, { w: 200, h: 200 })).toEqual({
      x: 100,
      y: 100,
    });
  });

  it("walks round the slots, skipping blank ones, and stays put when none is left", () => {
    const only = new Set([1, 5]);
    const ok = (i: number) => only.has(i);
    expect(nextSlot(-1, 1, ok)).toBe(1);
    expect(nextSlot(1, 1, ok)).toBe(5);
    expect(nextSlot(5, 1, ok)).toBe(1);
    expect(nextSlot(1, -1, ok)).toBe(5);
    expect(nextSlot(3, 1, () => false)).toBe(3);
  });
});
