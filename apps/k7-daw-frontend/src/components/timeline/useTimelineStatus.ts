// useTimelineStatus.ts — what the timeline tells the shell: the selection rectangle in drawn rows, the
// lanes and span it covers, the caret with its timecodes, and the view's state for the key
// conditions. One payload for the caret, because one gesture moves all of it.

import { beatsToPosition } from "@studio/k7-wasm/timecode";
import { useEffect, useMemo } from "react";
import type { useEdgeResize } from "../../hooks/useEdgeDrags";
import { m } from "../../paraglide/messages.js";
import { type Row, rowIndexOf } from "../../rows";
import type { useVerbs } from "../../state/shellStore";
import type { Tool } from "../../timelineTools";
import type { WebClip, WebProject } from "../../types";
import {
  type Caret,
  LABEL,
  type Move,
  type Selection,
  type Viewport,
} from "./shared";

interface UseTimelineStatusDeps {
  active: boolean;
  barBeats: number;
  beatHi: number;
  beatLo: number;
  caret: Caret;
  caretRow: Row | undefined;
  caretTrackId: string | null;
  clipUnderCaret: WebClip | null;
  feedEventsMove:
    | ((tracks: string, from: string, to: string) => void)
    | undefined;
  move: Move | null;
  onCaret: (
    c: Caret & {
      trackId: string | null;
      tc: string | null;
      eventTc: string | null;
      selection: { tracks: string; from: string; to: string } | null;
    },
  ) => void;
  proj: WebProject | null;
  resize: ReturnType<typeof useEdgeResize>["resize"];
  sel: Selection | null;
  setStatus: ReturnType<typeof useVerbs>["setStatus"];
  tool: Tool;
  visRows: Row[];
  zoom: Viewport[];
}

export function useTimelineStatus(d: UseTimelineStatusDeps) {
  const {
    active,
    barBeats,
    beatHi,
    beatLo,
    caret,
    caretRow,
    caretTrackId,
    clipUnderCaret,
    feedEventsMove,
    move,
    onCaret,
    proj,
    resize,
    sel,
    setStatus,
    tool,
    visRows,
    zoom,
  } = d;
  // The rectangle in on-screen rows, normalised so anchor-first and head-first draw the same box.
  const selBox = useMemo(() => {
    // Picked events are drawn on the events: no rectangle, and no range for the range verbs.
    if (sel?.clips) return null;
    if (!sel) return null;
    const a = rowIndexOf(visRows, sel.anchor.row);
    const b = rowIndexOf(visRows, sel.head.row);
    if (a < 0 || b < 0) return null;
    return {
      rowLo: Math.min(a, b),
      rowHi: Math.max(a, b),
      beatLo: Math.min(sel.anchor.beat, sel.head.beat),
      beatHi: Math.max(sel.anchor.beat, sel.head.beat),
    };
  }, [sel, visRows]);

  /** The lanes a rectangle covers that can actually hold events, comma-joined, and its span — null rather than an empty string. */
  const selRange = useMemo(() => {
    // A clicked clip is no RANGE: the range verbs would take in whatever else starts in its beats.
    if (!selBox || !proj) return null;
    const ids = visRows
      .slice(selBox.rowLo, selBox.rowHi + 1)
      .flatMap((r) =>
        r.kind === "track" && !r.track.generated ? [r.track.id] : [],
      );
    if (!ids.length) return null;
    const num = proj.timeSigNumerator;
    const den = proj.timeSigDenominator;
    return {
      tracks: ids.join(","),
      from: beatsToPosition(selBox.beatLo, num, den),
      to: beatsToPosition(selBox.beatHi, num, den),
    };
  }, [selBox, visRows, proj]);

  // The caret, whole: where it is, what it is over, and what it has selected — one payload, because one gesture moves all three.
  useEffect(() => {
    // The grid, read here rather than passed in: a beat means nothing without the time signature.
    const at = (beat: number): string | null =>
      proj
        ? beatsToPosition(beat, proj.timeSigNumerator, proj.timeSigDenominator)
        : null;
    onCaret({
      ...caret,
      trackId: caretTrackId,
      // LABEL is 'parked on the row's name', a row and not a moment, so it reports no timecode.
      tc: caret.beat === LABEL ? null : at(caret.beat),
      eventTc: clipUnderCaret ? at(clipUnderCaret.start) : null,
      selection: selRange,
    });
  }, [caret, caretTrackId, clipUnderCaret, selRange, proj, onCaret]);

  // While the bar is filling `events move`, the rectangle ANSWERS its region and re-answers on every change.
  useEffect(() => {
    if (!feedEventsMove || !selRange) return;
    feedEventsMove(selRange.tracks, selRange.from, selRange.to);
  }, [feedEventsMove, selRange]);

  useEffect(() => {
    if (!active) return;
    // A TOOL in hand outranks everything below: a press is about to do something other than what this pane usually does.
    if (tool !== "pointer") {
      setStatus(m["tl.toolPicked"]({ tool }));
      return;
    }
    // Move mode owns the status line: where the clip started, where it sits now, and how to finish.
    if (move && proj) {
      const num = proj.timeSigNumerator;
      const den = proj.timeSigDenominator;
      const from = beatsToPosition(move.origStart, num, den);
      const to = beatsToPosition(move.origStart + move.offset, num, den);
      setStatus(
        m["status.timeline.movingFromTo"]({ name: move.name, from, to }),
      );
      return;
    }
    // Same for a resize — a drag with no numbers is a guess, and the span is the whole point of the gesture.
    if (resize && proj) {
      const num = proj.timeSigNumerator;
      const den = proj.timeSigDenominator;
      setStatus(
        m["status.timeline.resizing"]({
          from: beatsToPosition(resize.start, num, den),
          to: beatsToPosition(resize.end, num, den),
          beats: resize.end - resize.start,
        }),
      );
      return;
    }
    // A zoom is a mode you can forget you are in, so say so on every line and name the way out.
    const z = zoom.length
      ? ` · ${m["status.timeline.zoomed"]({
          depth: zoom.length,
          from: Math.floor(beatLo / barBeats) + 1,
          to: Math.floor(beatHi / barBeats) + 1,
          rows: visRows.length,
        })}`
      : "";
    if (selBox) {
      setStatus(
        m["status.timeline.selection"]({
          beats: selBox.beatHi - selBox.beatLo + 1,
          rows: selBox.rowHi - selBox.rowLo + 1,
        }) + z,
      );
      return;
    }
    if (!caretRow) {
      setStatus("");
      return;
    }
    if (caret.beat !== LABEL) {
      const name = caretRow.kind === "track" ? caretRow.track.name : "";
      setStatus(m["status.timeline.caret"]({ name, beat: caret.beat + 1 }));
      return;
    }
    // A label says what m/s will act on — on a pattern lane that is its group, so the redirect doesn't look like a miss.
    if (caretRow.kind === "group")
      setStatus(
        m["status.timeline.selectedGroup"]({ name: caretRow.group.name }),
      );
    else if (caretRow.kind === "video")
      setStatus(
        m["status.timeline.selectedVideo"]({ name: caretRow.track.name }),
      );
    else if (caretRow.track.generated)
      setStatus(
        caretTrackId
          ? m["status.timeline.selectedLive"]({
              name: caretRow.track.name,
              group: caretTrackId,
            })
          : m["status.timeline.selectedLiveAlone"]({
              name: caretRow.track.name,
            }),
      );
    else
      setStatus(
        m["status.timeline.selectedTrack"]({ name: caretRow.track.name }),
      );
  }, [
    active,
    caret.beat,
    caretRow,
    caretTrackId,
    setStatus,
    // The readout also reflects the selection and zoom, which move neither the caret nor caretRow.
    selBox,
    zoom,
    beatLo,
    beatHi,
    barBeats,
    visRows,
    // Resize mode does too, and its numbers change on every frame of the drag.
    resize,
    // Move mode takes over the readout, so a pickup / nudge / drop must refresh it.
    move,
    // …and a tool outranks even that.
    tool,
    proj,
  ]);

  return { selBox, selRange };
}
