// useBeginClipDrag.ts — the press that starts moving a clip: what it takes in hand, the pointer it follows,
// and the finger's tap that covers the clip instead. Release and cancel are useClipDrag's, through
// the same drag ref.

import { snapTo } from "@studio/k7-wasm/gesture";
import { crossfadeLen } from "@studio/k7-wasm/gestureTimeline";
import { beatsToDuration, beatsToPosition } from "@studio/k7-wasm/timecode";
import type { DragHandlers } from "@studio/ui/lib/pointer";
import { holdToArm, openMenuAt } from "@studio/ui-timeline/hold";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useRef,
} from "react";
import type { SetStatus } from "../../hooks/useLogs";
import { m } from "../../paraglide/messages.js";
import { crossfadePair, type Tool, toolLine } from "../../timelineTools";
import type { WebProject, WebTrack } from "../../types";
import type { Move, Selection } from "./shared";

interface UseBeginClipDragDeps {
  dragRef: RefObject<{
    x: number;
    y: number;
    ppb: number;
    unit: number;
    moved: boolean;
    trackId: string;
    clipId: string;
  } | null>;
  follow: (press: { pointerId: number }, h: DragHandlers) => () => void;
  onToolLine: ((line: string) => void) | undefined;
  ppbRef: RefObject<number>;
  projRef: RefObject<WebProject | null>;
  readOnly: boolean;
  setMove: Dispatch<SetStateAction<Move | null>>;
  setSel: Dispatch<SetStateAction<Selection | null>>;
  setStatus: SetStatus;
  toolRef: RefObject<Tool>;
  unitRef: RefObject<number>;
}

export function useBeginClipDrag(d: UseBeginClipDragDeps) {
  const {
    dragRef,
    follow,
    onToolLine,
    ppbRef,
    projRef,
    readOnly,
    setMove,
    setSel,
    setStatus,
    toolRef,
    unitRef,
  } = d;
  // The tap of a finger covers the clip with the caret, as a click does; `coverClip` is built further down.
  const coverClipRef = useRef<
    (m: Pick<Move, "trackId" | "origStart" | "length">, add?: boolean) => void
  >(() => {});

  const beginClipDrag = useCallback(
    (
      e: React.PointerEvent,
      track: WebTrack,
      c: WebProject["tracks"][0]["clips"][0],
    ) => {
      // LEFT button, the one you already have on the clip.
      if (e.button !== 0) return;
      e.stopPropagation();
      // Shift or Cmd adds the event to the picked ones, or takes it back out, and grabs nothing.
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        coverClipRef.current(
          { trackId: track.id, origStart: c.start, length: c.length },
          true,
        );
        return;
      }
      // A tool other than the pointer answers the press itself and the grab never starts — with the grab's own three guards (docs/timeline.md).
      if (toolRef.current !== "pointer" && onToolLine) {
        e.preventDefault();
        if (readOnly || track.generated || c.frozen) return;
        const p = projRef.current;
        if (!p) return;
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        // The clip's own left edge IS its start, so the pointer's beat needs no scroll or gutter arithmetic.
        const at =
          c.start + (e.clientX - r.left) / Math.max(1e-6, ppbRef.current);
        const tc = (b: number) =>
          beatsToPosition(b, p.timeSigNumerator, p.timeSigDenominator);
        // The crossfade is about TWO events: a drag sizes it, a click makes the default, Alt takes it away.
        if (toolRef.current === "crossfade") {
          const pair = crossfadePair(track.clips, c, at);
          if (!pair)
            return void setStatus(m["status.timeline.noCrossfadePair"]());
          const x0 = e.clientX;
          const alt = e.altKey;
          const lenAt = (x: number) => crossfadeLen(x - x0, ppbRef.current);
          const move = (ev: PointerEvent) =>
            setStatus(
              m["status.timeline.crossfadeLength"]({
                beats: lenAt(ev.clientX),
              }),
            );
          const up = (u: PointerEvent) => {
            const len = alt ? 0 : lenAt(u.clientX);
            const dur =
              len > 0
                ? beatsToDuration(len, p.timeSigNumerator, p.timeSigDenominator)
                : "0";
            onToolLine?.(
              `event crossfade ${track.id} ${tc(pair.a.start)} ${tc(pair.b.start)} ${dur}`,
            );
          };
          follow(e, {
            move,
            end: up,
            cancel: () => setStatus(m["status.timeline.crossfadeDropped"]()),
          });
          return;
        }
        // A cut lands on the grid as a drag does, Shift freeing it (apps/k7-daw-wasm/gesture/src/snap.rs).
        const snapped = e.shiftKey ? at : snapTo(at, unitRef.current);
        const act = toolLine(toolRef.current, {
          track: track.id,
          name: c.name || c.id,
          start: c.start,
          length: c.length,
          at: snapped,
          tc: tc(c.start),
          atTc: tc(snapped),
          muted: c.disabled,
        });
        if (act?.line) onToolLine?.(act.line);
        if (act) setStatus(act.note);
        return;
      }
      const el = e.currentTarget as HTMLElement;
      const grab = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      // No MOVE on a generated, frozen or read-only lane — there is a clip to look at and nothing to write (apps/k7-daw-wasm/song/docs/freeze.md).
      const movable = !(readOnly || track.generated || c.frozen);
      const mv: Move = {
        trackId: track.id,
        clipId: c.id,
        origStart: c.start,
        length: c.length,
        name: c.name || c.id,
        offset: 0,
        toTrackId: track.id,
        dragging: true,
      };
      const start = () => {
        el.setPointerCapture?.(grab.pointerId);
        dragRef.current = {
          x: grab.x,
          y: grab.y,
          ppb: ppbRef.current,
          unit: unitRef.current,
          moved: false,
          trackId: track.id,
          clipId: c.id,
        };
        if (!movable) return;
        setSel(null);
        setMove(mv);
      };
      // A finger holds before the grab (a stray swipe moves no clip); a tap selects, a hold released in place opens the menu.
      if (e.pointerType !== "touch" || !movable) return start();
      holdToArm(
        e,
        {
          arm: start,
          tap: () => coverClipRef.current(mv),
          release: (x, y) => openMenuAt(el, x, y),
        },
        el,
      );
    },
    [readOnly, onToolLine, setStatus, follow],
  );

  return { coverClipRef, beginClipDrag };
}
