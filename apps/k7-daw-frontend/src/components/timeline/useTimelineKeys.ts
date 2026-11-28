// useTimelineKeys.ts — the arrangement's own keys, and only those: Escape's innermost rungs, and moving
// the caret, the selection's head or the clip in hand. Every discrete action is a command bound in
// keys.ts.

import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useEffect,
} from "react";
import { caretKeyDelta } from "../../caretKeys";
import { isTyping } from "../../hooks/useWindowKey";
import { m } from "../../paraglide/messages.js";
import { useEscapeLayer } from "../../popins";
import type { useVerbs } from "../../state/shellStore";
import { moveNudge, type TimelineMode } from "../../timelineMode";
import { type Caret, LABEL, type Move, type Selection } from "./shared";
import type { useClipDrag } from "./useClipDrag";
import type { useTimelineCaret } from "./useTimelineCaret";

interface UseTimelineKeysDeps {
  active: boolean;
  clampCaret: ReturnType<typeof useTimelineCaret>["clampCaret"];
  commitMove: ReturnType<typeof useClipDrag>["commitMove"];
  mode: TimelineMode;
  modeRef: RefObject<TimelineMode>;
  moveHead: (dBeat: number, dRow: number) => void;
  nudgeMove: (d: number) => void;
  selRef: RefObject<Selection | null>;
  setCaret: Dispatch<SetStateAction<Caret>>;
  setMove: Dispatch<SetStateAction<Move | null>>;
  setSel: Dispatch<SetStateAction<Selection | null>>;
  setStatus: ReturnType<typeof useVerbs>["setStatus"];
  step: (c: Caret, delta: number) => Caret;
}

export function useTimelineKeys(d: UseTimelineKeysDeps) {
  const {
    active,
    clampCaret,
    commitMove,
    mode,
    modeRef,
    moveHead,
    nudgeMove,
    selRef,
    setCaret,
    setMove,
    setSel,
    setStatus,
    step,
  } = d;
  // Escape backs out of a move in hand or a drawn selection — the ladder's innermost rungs, so the shell never also leaves the fullscreen pane.
  useEscapeLayer(active && mode !== "normal", () => {
    if (modeRef.current === "move") {
      setMove(null);
      setStatus(m["status.timeline.moveCancelled"]());
      return;
    }
    const s = selRef.current;
    setSel(null);
    if (s) setCaret(clampCaret(s.head)); // the caret lands where the selection ended
    setStatus(m["status.timeline.selectionCancelled"]());
  });

  // Caret movement and growing the selection, and only that — every discrete action is a command bound in keys.ts.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.key === "Escape") return;
      // One block per MODE, and the mode is derived from the state this used to read directly (timelineMode.ts).
      if (modeRef.current === "move") {
        // Move swallows keys HARD, the ones it answers and every other: a nudge must not also scroll the pane.
        const d = moveNudge(e.key);
        if (d) nudgeMove(d);
        else if (e.key === "Enter") commitMove();
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const selecting = modeRef.current === "select";
      // hjkl and the arrows walk in both remaining modes; WHAT they walk is the difference between them.
      const d = caretKeyDelta(e);
      if (!d) return;
      // Left off beat 1 selects the label; right returns to the lane, unless the row has none (clampCaret pins it).
      if (selecting) moveHead(d.dCol, d.dRow);
      else if (d.dCol)
        setCaret((c) =>
          clampCaret({
            ...c,
            beat: d.dCol < 0 ? Math.max(LABEL, c.beat - 1) : c.beat + 1,
          }),
        );
      // Up/down walk the rows: all of them with a label selected, only beat-holding lanes when in the lane.
      else setCaret((c) => step(c, d.dRow));
      e.preventDefault();
    };
    // Capture phase, so move mode's enter is intercepted before the shell's bubble-phase listener sees it.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, clampCaret, step, moveHead, nudgeMove, commitMove]);
}
