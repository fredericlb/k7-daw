// HoverLine.tsx — a faint line across every lane at the tick an Apple Pencil hovers over, so the grid
// position a touch will land on shows before the tip touches. Pen only: a mouse already has its cursor.
// It moves itself from the scroller's pointer events and never re-renders the timeline (docs/timeline.md).

import { cn } from "@studio/ui/lib/utils";
import { nearestTick } from "@studio/ui-timeline/ticks";
import { type RefObject, useEffect, useRef } from "react";
import { GROW } from "./grow";

export function HoverLine({
  scroller,
  ticks,
  beatLo,
  ppb,
  height,
}: {
  scroller: RefObject<HTMLElement | null>;
  ticks: readonly number[]; // the beats the ruler drew, the grid a touch snaps to
  beatLo: number;
  ppb: number;
  height: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // The latest view, read by the listeners without re-subscribing them on every render.
  const view = useRef({ ticks, beatLo, ppb });
  view.current = { ticks, beatLo, ppb };
  useEffect(() => {
    const host = scroller.current;
    const el = ref.current;
    if (!host || !el) return;
    const hide = () => {
      el.style.visibility = "hidden";
    };
    const move = (e: PointerEvent) => {
      // Hovering only: a pressed tip is a gesture, which draws its own ghosts.
      if (e.pointerType !== "pen" || e.buttons !== 0) return hide();
      const box = el.parentElement?.getBoundingClientRect();
      if (!box || e.clientX < box.left || e.clientX > box.right) return hide();
      const { ticks: t, beatLo: lo, ppb: p } = view.current;
      const raw = Math.max(0, lo + (e.clientX - box.left) / p);
      const beat = nearestTick(t, raw) ?? raw;
      el.style.transform = `translateX(${(beat - lo) * p}px)`;
      el.style.visibility = "visible";
    };
    host.addEventListener("pointermove", move, { passive: true });
    host.addEventListener("pointerdown", hide, { passive: true });
    host.addEventListener("pointerleave", hide, { passive: true });
    host.addEventListener("scroll", hide, { passive: true });
    return () => {
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerdown", hide);
      host.removeEventListener("pointerleave", hide);
      host.removeEventListener("scroll", hide);
    };
  }, [scroller]);
  return (
    <div
      ref={ref}
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-20 w-px bg-fg-2/40",
        GROW,
      )}
      style={{ visibility: "hidden", height }}
    />
  );
}
