// useCaretMoves.ts — moving by keyboard: the caret a row at a time, the selection's head over every
// row, and the nudge of a clip in hand, each kept inside what is drawn.
//

import { type Dispatch, type SetStateAction, useCallback } from "react";
import { useLatest } from "../../hooks/useLatest";
import { findRow, isCellRow, rowKey, stepRow } from "../../rows";
import {
  type Caret,
  type Cell,
  LABEL,
  type Move,
  type Selection,
} from "./shared";
import type { useTimelineCaret } from "./useTimelineCaret";
import type { useTimelineViewport } from "./useTimelineViewport";

interface UseCaretMovesDeps {
  beatHi: ReturnType<typeof useTimelineViewport>["beatHi"];
  beatLo: ReturnType<typeof useTimelineViewport>["beatLo"];
  clampCaret: ReturnType<typeof useTimelineCaret>["clampCaret"];
  rowsRef: ReturnType<typeof useTimelineViewport>["rowsRef"];
  sel: Selection | null;
  setMove: Dispatch<SetStateAction<Move | null>>;
  setSel: Dispatch<SetStateAction<Selection | null>>;
  visRows: ReturnType<typeof useTimelineViewport>["visRows"];
}

export function useCaretMoves(d: UseCaretMovesDeps) {
  const { beatHi, beatLo, clampCaret, rowsRef, sel, setMove, setSel, visRows } =
    d;
  // One row up/down: every row when a label is selected, only clip-holding lanes otherwise. Stays put at the ends.
  const step = useCallback(
    (c: Caret, delta: number): Caret =>
      clampCaret({
        ...c,
        row: stepRow(
          rowsRef.current,
          c.row,
          delta,
          c.beat === LABEL ? undefined : isCellRow,
        ),
      }),
    [clampCaret],
  );

  // The selection's head: unlike the caret it holds a real beat and walks EVERY row, groups and pattern lanes too.
  const clampCell = useCallback(
    (c: Cell): Cell => {
      const row = findRow(visRows, c.row) ?? visRows[0];
      if (!row) return c;
      return {
        row: rowKey(row),
        beat: Math.max(beatLo, Math.min(c.beat, beatHi)),
      };
    },
    [visRows, beatLo, beatHi],
  );

  // A ref so the key handler can branch on "is a selection live" without rebinding the listener on every head move.
  const selRef = useLatest<Selection | null>(sel);

  const moveHead = useCallback(
    (dBeat: number, dRow: number) =>
      setSel((s) =>
        s
          ? {
              ...s,
              // Reshaped by hand: a rectangle now, no longer the events that were picked.
              clips: undefined,
              head: clampCell({
                row: dRow
                  ? stepRow(rowsRef.current, s.head.row, dRow)
                  : s.head.row,
                beat: s.head.beat + dBeat,
              }),
            }
          : s,
      ),
    [clampCell],
  );

  // Nudge the pickup by `d` beats, kept inside what is drawn. `offset` is relative to origStart, so the ghost never moves.
  const nudgeMove = useCallback(
    (d: number) =>
      setMove((m) =>
        m
          ? {
              ...m,
              offset:
                Math.max(0, Math.min(m.origStart + m.offset + d, beatHi + 1)) -
                m.origStart,
            }
          : m,
      ),
    [beatHi],
  );

  return { step, clampCell, selRef, moveHead, nudgeMove };
}
