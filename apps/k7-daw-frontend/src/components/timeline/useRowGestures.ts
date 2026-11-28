// useRowGestures.ts — the gestures on a lane's header: select, shift-pick several, double-click to point
// the shell at it, and drag to a new slot. A drag that moved must not also read as the click that
// selects.

import { usePointerFollow } from "@studio/ui-timeline/drag";
import { holdToArm } from "@studio/ui-timeline/hold";
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useRef,
  useState,
} from "react";
import { togglePicked } from "../../lanePick";
import { useEscapeLayer } from "../../popins";
import {
  dropLaneOf,
  type LaneFamily,
  orderableLane,
  type Row,
  type RowTarget,
  rowKey,
  rowTarget,
} from "../../rows";
import { DRAG_SLOP } from "../../videoDrag";
import { type Caret, LABEL, type Selection } from "./shared";

interface UseRowGesturesDeps {
  active: boolean;
  caret: Caret;
  onFocusRow: ((target: RowTarget) => void) | undefined;
  onReorder:
    | ((family: LaneFamily, lane: string, target: string) => void)
    | undefined;
  readOnly: boolean;
  rows: Row[];
  setCaret: Dispatch<SetStateAction<Caret>>;
  setSel: Dispatch<SetStateAction<Selection | null>>;
}

export function useRowGestures(d: UseRowGesturesDeps) {
  const {
    active,
    caret,
    onFocusRow,
    onReorder,
    readOnly,
    rows,
    setCaret,
    setSel,
  } = d;
  // The lanes shift-clicked together, by track id — what the right-click offers to group (docs/timeline.md).
  const [picked, setPicked] = useState<string[]>([]);
  // Select mode, a finger's Shift: while it is on, a tap on a track's name picks the lane or drops it.
  const [picking, setPicking] = useState(false);
  const togglePicking = useCallback(() => {
    setPicking((on) => !on);
    setPicked([]);
  }, []);
  useEscapeLayer(active && picking, togglePicking);
  // Click a header: the row itself is selected, and a live rectangle is dropped, or a click would leave two selections drawn.
  const selectRow = useCallback((row: Row) => {
    setSel(null);
    setPicked([]);
    setCaret({ row: rowKey(row), beat: LABEL });
  }, []);
  // Shift-click a track's header: it joins the picked lanes, or leaves them; the lane named before it joins too, as the anchor.
  const pickRow = useCallback(
    (row: Row) => {
      if (row.kind !== "track") return selectRow(row);
      const id = row.track.id;
      const anchor =
        !picking && caret.row.startsWith("track:")
          ? caret.row.slice("track:".length)
          : null;
      setSel(null);
      setPicked((cur) => togglePicked(cur, id, anchor));
      setCaret({ row: rowKey(row), beat: LABEL });
    },
    [selectRow, caret.row, picking],
  );

  // Double-click a header: the shell points its other panes at the row. Nothing is written.
  const focusRow = useCallback(
    (row: Row) => {
      const target = rowTarget(row);
      if (target) onFocusRow?.(target);
    },
    [onFocusRow],
  );

  /** Dragging a header to a new slot: which lane is in hand, and which row's place it would take. */
  const [rowDrag, setRowDrag] = useState<{
    family: LaneFamily;
    lane: string;
    over: string | null;
  } | null>(null);
  // Read by the gutter's own onClick: a drag that moved must not also read as the click that selects the row.
  const rowMoved = useRef(false);
  // Every window-level drag here follows ONE pointer and abandons on a cancel — @studio/ui-timeline/drag.
  const follow = usePointerFollow();

  const beginRowDrag = useCallback(
    (e: React.PointerEvent, row: Row) => {
      if (e.button !== 0 || readOnly || !onReorder) return;
      // The gutter carries controls — mute, solo, arm, the ⋮ menu. A press on one of those is not a press on the handle.
      if ((e.target as HTMLElement).closest?.("button")) return;
      const from = orderableLane(row);
      if (!from) return;
      rowMoved.current = false;
      const y0 = e.clientY;
      const onMove = (ev: PointerEvent) => {
        if (!rowMoved.current && Math.abs(ev.clientY - y0) <= DRAG_SLOP) return;
        rowMoved.current = true;
        // The row under the pointer off the DOM, as every other drag here does — rows have three heights.
        const key = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest?.("[data-sel-row]")
          ?.getAttribute("data-sel-row");
        const over = dropLaneOf(rows, key, from.family);
        setRowDrag({ family: from.family, lane: from.lane, over });
      };
      const onUp = () => {
        setRowDrag((d) => {
          // A drop on nothing, or on the lane's own row, writes nothing: there is no move to journal.
          if (d?.over && d.over !== d.lane) onReorder(d.family, d.lane, d.over);
          return null;
        });
      };
      // A cancel drops the lane where it was: the next click elsewhere must not complete the move.
      const grab = () =>
        follow(e, { move: onMove, end: onUp, cancel: () => setRowDrag(null) });
      // A finger holds first, so a stray swipe on the gutter reorders nothing (@studio/ui-timeline/hold).
      holdToArm(e, { arm: grab }, e.currentTarget as HTMLElement);
    },
    [readOnly, onReorder, rows, follow],
  );

  // The gutter is the row's handle on all three kinds of row, paired with `select-none`: a double-click would else select the name.
  const gutterProps = useCallback(
    (row: Row) => ({
      onPointerDown: (e: React.PointerEvent) => beginRowDrag(e, row),
      // Swallowed after a drag: the same press cannot both move the lane and select it.
      onClick: (e: React.MouseEvent) => {
        if (rowMoved.current) return;
        if (e.shiftKey || picking) pickRow(row);
        else selectRow(row);
      },
      onDoubleClick: () => focusRow(row),
    }),
    [selectRow, pickRow, picking, focusRow, beginRowDrag],
  );

  return { picked, picking, togglePicking, rowDrag, follow, gutterProps };
}
