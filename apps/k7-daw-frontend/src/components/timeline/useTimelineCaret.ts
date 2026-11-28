// useTimelineCaret.ts — the caret and what it is over: kept on a row that can hold it, the clip under it
// (or the one picked) the Editor panel edits, its copies elsewhere and the lane m and s aim at.
//

import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
} from "react";
import { materialInstances, materialOf } from "../../clipInstances";
import { findRow, isCellRow, rowKey, rowTarget } from "../../rows";
import type { EditFocus } from "../../shellEquality";
import type { WebProject } from "../../types";
import { type Caret, LABEL, NATURAL, type Selection, samePick } from "./shared";
import type { useTimelineViewport } from "./useTimelineViewport";

interface UseTimelineCaretDeps {
  active: boolean;
  beatHi: ReturnType<typeof useTimelineViewport>["beatHi"];
  beatLo: ReturnType<typeof useTimelineViewport>["beatLo"];
  caret: Caret;
  onEditTarget: (t: EditFocus | null) => void;
  proj: WebProject | null;
  sel: Selection | null;
  setCaret: Dispatch<SetStateAction<Caret>>;
  visRows: ReturnType<typeof useTimelineViewport>["visRows"];
}

export function useTimelineCaret(d: UseTimelineCaretDeps) {
  const {
    active,
    beatHi,
    beatLo,
    caret,
    onEditTarget,
    proj,
    sel,
    setCaret,
    visRows,
  } = d;
  // Keep the caret somewhere it can actually be: rows come and go, and not every row can hold a beat.
  const clampCaret = useCallback(
    (c: Caret): Caret => {
      // Prefer the first row that can hold a BEAT — visRows[0] would open on a group header on many songs.
      const row =
        findRow(visRows, c.row) ?? visRows.find(isCellRow) ?? visRows[0];
      if (!row) return { row: "", beat: LABEL };
      // Left off the view's first beat selects the row: beatLo is that edge whether it is beat 1 or a zoom's start.
      const beat = !isCellRow(row) // a group / generated lane is label-only
        ? LABEL
        : c.beat < beatLo
          ? LABEL
          : Math.min(c.beat, beatHi);
      return { row: rowKey(row), beat };
    },
    [visRows, beatLo, beatHi],
  );

  // Settle the caret whenever the rows change or a zoom moves the walls in around it.
  useEffect(() => {
    if (visRows.length) setCaret((c) => clampCaret(c));
  }, [visRows, clampCaret]);

  const caretRow = useMemo(
    () => findRow(visRows, caret.row),
    [visRows, caret.row],
  );

  // The clip under the caret — what the Editor panel edits. A selected label is not a hovered clip, so it clears.
  const clipUnderCaret = useMemo(() => {
    if (caret.beat === LABEL || caretRow?.kind !== "track") return null;
    return (
      caretRow.track.clips.find(
        (c) =>
          caret.beat >= c.start &&
          caret.beat < c.start + (c.length > 0 ? c.length : NATURAL),
      ) ?? null
    );
  }, [caretRow, caret.beat]);
  // A single picked event is what the Editor panel edits; with none picked, the caret's.
  const focus = useMemo(() => {
    const one = sel?.clips?.length === 1 ? sel.clips[0] : null;
    if (!one)
      return clipUnderCaret && caretRow?.kind === "track"
        ? { clip: clipUnderCaret, track: caretRow.track.id }
        : null;
    const r = findRow(visRows, `track:${one.trackId}`);
    const c =
      r?.kind === "track"
        ? r.track.clips.find((x) => samePick(one, one.trackId, x.start))
        : undefined;
    return c ? { clip: c, track: one.trackId } : null;
  }, [sel, visRows, clipUnderCaret, caretRow]);
  useEffect(() => {
    if (!active) return;
    onEditTarget(
      proj && focus
        ? { kind: "clip", project: proj, clip: focus.clip, track: focus.track }
        : null,
    );
  }, [active, proj, focus, onEditTarget]);

  // Which materials are placed more than once, and where each one's first placement is — one pass per compile.
  const instances = useMemo(
    () => materialInstances(proj?.tracks ?? []),
    [proj],
  );
  /** The material the caret is parked on when it has copies elsewhere — null when it is placed only once. */
  const kinOfCaret = useMemo(() => {
    if (!focus) return null;
    const ref = materialOf(focus.clip);
    return (instances.get(ref)?.n ?? 0) > 1 ? ref : null;
  }, [focus, instances]);

  // What m/s aim at from here — a lane's track, a header's group, a pattern lane's GROUP. See docs/timeline.md.
  const caretTrackId = useMemo(() => {
    const target = caretRow && rowTarget(caretRow);
    // A video lane is not an engine track: the caret reports no track id on one, so every consumer downstream refuses it.
    return !target || target.kind === "video" ? null : target.id;
  }, [caretRow]);
  // …reported to the shell further down, once the selection rectangle it also carries exists.

  return {
    clampCaret,
    caretRow,
    clipUnderCaret,
    focus,
    instances,
    kinOfCaret,
    caretTrackId,
  };
}
