// radialGeometry.ts — where a ring's sectors are drawn: an annular wedge per slot, clockwise from the top, and the centre kept on screen.
// A reader would get wrong the angle origin: 0° is the TOP and grows clockwise, the order `radials.json` is written in.

/** The hub's radius, then the first ring's inner and outer edge, then the second's: the second sits beyond the first. */
export const HUB_R = 46;
export const RING_1 = { from: 50, to: 112 } as const;
export const RING_2 = { from: 116, to: 172 } as const;
const GAP_DEG = 1.5;
const MARGIN = 8;

const rad = (deg: number) => (deg * Math.PI) / 180;

/** A point at `r` from the centre and `deg` clockwise from the top. */
function polar(r: number, deg: number): { x: number; y: number } {
  return { x: r * Math.sin(rad(deg)), y: -r * Math.cos(rad(deg)) };
}

/** The path of slot `i` of 8 between two radii, in a square whose middle is `c` from its corner: a button's `clip-path`. */
export function wedge(i: number, from: number, to: number, c: number): string {
  const a0 = i * 45 - 22.5 + GAP_DEG;
  const a1 = i * 45 + 22.5 - GAP_DEG;
  const p = (r: number, a: number) => {
    const { x, y } = polar(r, a);
    return `${(c + x).toFixed(2)} ${(c + y).toFixed(2)}`;
  };
  return `M ${p(from, a0)} L ${p(to, a0)} A ${to} ${to} 0 0 1 ${p(to, a1)} L ${p(from, a1)} A ${from} ${from} 0 0 0 ${p(from, a0)} Z`;
}

/** Where slot `i`'s icon sits: the middle of its wedge. */
export function iconAt(
  i: number,
  ring: { from: number; to: number },
): { x: number; y: number } {
  return polar((ring.from + ring.to) / 2, i * 45);
}

/** The ring's centre for a click at (x, y): at the click, unless the ring would leave the viewport. */
export function clampCentre(
  x: number,
  y: number,
  extent: number,
  viewport: { w: number; h: number },
): { x: number; y: number } {
  const within = (v: number, size: number) =>
    size < 2 * (extent + MARGIN)
      ? size / 2
      : Math.max(extent + MARGIN, Math.min(v, size - extent - MARGIN));
  return { x: within(x, viewport.w), y: within(y, viewport.h) };
}

/** The next slot clockwise (`+1`) or counter-clockwise (`-1`) from `at` that `ok` accepts, or `at` when none does. */
export function nextSlot(
  at: number,
  step: 1 | -1,
  ok: (i: number) => boolean,
): number {
  for (let n = 1; n <= 8; n++) {
    const i = (((at + step * n) % 8) + 8) % 8;
    if (ok(i)) return i;
  }
  return at;
}
