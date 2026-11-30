// RadialMenu.tsx — the right-click as a ring of eight sectors round the click, a group opening a second ring beyond it.
// A reader would get wrong that the hub is a button: it only reads out the entry under the pointer or the keys, and a group's second ring is drawn only while it is open.

import type { Radial } from "@studio/k7-wasm/menu";
import { useDismiss } from "@studio/ui/point-menu";
import { useEffect, useMemo, useRef, useState } from "react";
import { type Entry, entryOf, type RadialPick } from "../radialEntries";
import { Sector } from "./RadialSector";
import { clampCentre, HUB_R, nextSlot, RING_1, RING_2 } from "./radialGeometry";

/** Which sector is lit: the ring (1 or 2) and its slot. */
interface At {
  ring: 1 | 2;
  i: number;
}

export function RadialMenu({
  radial,
  title,
  x,
  y,
  canAct,
  onPick,
  onHint,
  onClose,
}: {
  radial: Radial;
  /** What the ring is on, read in the hub while nothing is lit. */
  title?: string | null;
  /** Viewport coordinates of the click. */
  x: number;
  y: number;
  /** Whether this surface can copy and paste: a second device has no clipboard. */
  canAct: boolean;
  onPick: (pick: RadialPick) => void;
  /** The sentence of the lit entry, for the host's status line — stable, as it is also called from an unmount cleanup. */
  onHint?: (hint: string) => void;
  onClose: () => void;
}) {
  const entries = useMemo(
    () => radial.slots.map((s) => entryOf(s, canAct)),
    [radial, canAct],
  );
  const hasGroup = entries.some((e) => e?.children);
  const extent = hasGroup ? RING_2.to : RING_1.to;
  const centre = clampCentre(x, y, extent, {
    w: window.innerWidth,
    h: window.innerHeight,
  });
  const [open, setOpen] = useState<number | null>(null);
  const [lit, setLit] = useState<At | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // Escape first closes an open group, then the ring.
  useDismiss(ref, onClose, {
    onEscape: () => {
      if (open === null) return false;
      setOpen(null);
      setLit(null);
      return true;
    },
  });

  const second = open === null ? null : (entries[open]?.children ?? null);
  const at = (a: At | null): Entry | null =>
    a ? ((a.ring === 1 ? entries[a.i] : second?.[a.i]) ?? null) : null;
  const current = at(lit);
  // The sentence is also on the status line, read while the ring is open.
  useEffect(() => onHint?.(current?.hint ?? ""), [current, onHint]);
  useEffect(() => () => onHint?.(""), [onHint]);

  const pick = (e: Entry) => {
    if (e.reason || !e.pick) return;
    onPick(e.pick);
    onClose();
  };
  const light = (ring: 1 | 2, i: number, e: Entry | null) => {
    if (!e) return;
    setLit({ ring, i });
    if (ring === 1 && e.children) setOpen(i);
  };

  // Arrows walk the lit ring clockwise, Enter picks or opens, taken before the shell's own keys.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e) => {
    const ring = lit?.ring ?? (open === null ? 1 : 2);
    const list = ring === 1 ? entries : (second ?? []);
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (step) {
      const to = nextSlot(
        lit?.ring === ring ? lit.i : -1,
        step,
        (i) => list[i] != null,
      );
      if (list[to]) light(ring, to, list[to]);
    } else if (e.key === "Enter" || e.key === " ") {
      if (!current) return;
      if (current.children && lit?.ring === 1) {
        setOpen(lit.i);
        const first = current.children.findIndex((c) => c != null);
        if (first >= 0) setLit({ ring: 2, i: first });
      } else pick(current);
    } else return;
    e.stopPropagation();
    e.preventDefault();
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  const size = 2 * extent;
  const reading = current ?? null;
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={title ?? undefined}
      onContextMenu={(e) => e.preventDefault()}
      className="pointer-events-none fixed z-(--k7-z-menu) select-none [-webkit-touch-callout:none]"
      style={{
        left: centre.x - extent,
        top: centre.y - extent,
        width: size,
        height: size,
      }}
    >
      {entries.map((e, i) => (
        <Sector
          // biome-ignore lint/suspicious/noArrayIndexKey: a slot IS its index; the ring never reorders.
          key={i}
          i={i}
          ring={RING_1}
          extent={extent}
          entry={e}
          lit={lit?.ring === 1 && lit.i === i}
          opened={open === i}
          onLight={() => light(1, i, e)}
          onPick={() => (e?.children ? light(1, i, e) : e && pick(e))}
        />
      ))}
      {open !== null &&
        entries[open]?.children?.map((c, i) => (
          <Sector
            // biome-ignore lint/suspicious/noArrayIndexKey: a slot IS its index; the ring never reorders.
            key={`c${i}`}
            i={i}
            ring={RING_2}
            extent={extent}
            entry={c}
            lit={lit?.ring === 2 && lit.i === i}
            onLight={() => light(2, i, c)}
            onPick={() => c && pick(c)}
          />
        ))}
      <div
        aria-hidden="true"
        className="menu pointer-events-none absolute flex items-center justify-center rounded-full p-2 text-center text-[11px] leading-tight text-fg-1"
        style={{
          left: extent - HUB_R,
          top: extent - HUB_R,
          width: 2 * HUB_R,
          height: 2 * HUB_R,
        }}
      >
        <span className={`line-clamp-4 ${reading?.reason ? "text-fg-2" : ""}`}>
          {reading ? (reading.reason ?? reading.text) : (title ?? "")}
        </span>
      </div>
    </div>
  );
}
