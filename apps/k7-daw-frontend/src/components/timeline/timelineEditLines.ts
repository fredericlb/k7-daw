// timelineEditLines.ts — the handle's edit verbs: copy what the rectangle holds, and the command
// lines that paste, split, delete or fill it. Plain functions of what is drawn: they write nothing,
// the shell runs the line they answer.

import {
  copyEvents,
  droppedCount,
  pasteEvents,
} from "@studio/k7-wasm/clipboard";
import { beatsToPosition } from "@studio/k7-wasm/timecode";
import { m } from "../../paraglide/messages.js";
import { laneOf, rowIndexOf } from "../../rows";
import { pictureToolLine, toolLine } from "../../timelineTools";
import type { TimelineHandle } from "../TimelineTab";
import { LABEL, laneEvents, NATURAL, samePick } from "./shared";
import type { UseTimelineHandleDeps } from "./useTimelineHandle";

export function timelineEditLines(
  d: UseTimelineHandleDeps,
): Pick<
  TimelineHandle,
  "copy" | "pasteLine" | "splitLine" | "sequenceLine" | "deleteLine"
> {
  const { caret, caretRow, clipUnderCaret, proj, selRef, setSel, visRows } = d;
  return {
    /** `selection copy` — the events inside the rectangle, relative to its corner; TRACK rows only, skipped rather than counted. */
    copy: () => {
      const s = selRef.current;
      /** NO RECTANGLE: the PLACEMENT under the caret is what gets copied — a lane's unit is a clip rather than a grid step. */
      if (!s) {
        const c = clipUnderCaret;
        // A generated lane's clips are the scheduler's look-ahead, backed by no file — there is no placement to put down.
        if (!c || caretRow?.kind !== "track" || caretRow.track.generated)
          return null;
        const len = c.length > 0 ? c.length : NATURAL;
        return copyEvents([laneEvents(caretRow)], c.start, c.start + len);
      }
      // PICKED events: those placements alone, each lane's in row order, the copy's corner at the earliest.
      if (s.clips) {
        const picks = s.clips;
        const lanes = visRows.flatMap((r) => {
          if (r.kind !== "track" || r.track.generated) return [];
          const lane = laneEvents(r);
          const events = lane.events.filter((e) =>
            picks.some((p) => samePick(p, r.track.id, e.start)),
          );
          return events.length ? [{ ...lane, events }] : [];
        });
        if (!lanes.length) return null;
        const lo = Math.min(...picks.map((p) => p.start));
        const hi = Math.max(...picks.map((p) => p.start + p.length));
        return copyEvents(lanes, lo, hi);
      }
      const a = rowIndexOf(visRows, s.anchor.row);
      const b = rowIndexOf(visRows, s.head.row);
      if (a < 0 || b < 0) return null;
      const lo = Math.min(s.anchor.beat, s.head.beat);
      const hi = Math.max(s.anchor.beat, s.head.beat);
      const lanes = visRows
        .slice(Math.min(a, b), Math.max(a, b) + 1)
        .flatMap((r) =>
          r.kind === "track" && !r.track.generated ? [laneEvents(r)] : [],
        );
      return lanes.length ? copyEvents(lanes, lo, hi + 1) : null;
    },
    /** `selection paste` — one `events add`, so twelve placements are one journal entry; the lanes are the track rows from the CARET down. */
    pasteLine: (c) => {
      if (c.kind !== "events") return { note: m["tl.sel.clipboardNotes"]() };
      if (!proj || caret.beat === LABEL)
        return {
          note: m["tl.sel.caretOnLabel"](),
        };
      const at = rowIndexOf(visRows, caret.row);
      if (at < 0) return { note: m["tl.sel.caretNoRow"]() };
      const lanes = visRows
        .slice(at)
        .flatMap((r) =>
          r.kind === "track" && !r.track.generated ? [r.track.id] : [],
        );
      const out = pasteEvents(c, lanes, caret.beat);
      if (!out.length)
        return {
          note: m["tl.sel.nothingToPaste"](),
        };
      const num = proj.timeSigNumerator;
      const den = proj.timeSigDenominator;
      // `start` is the only field re-spelled: it is a position in the ARRANGEMENT and the paste moved it.
      const payload = out.map((e) => ({
        track: e.track,
        ref: e.ref,
        start: beatsToPosition(e.start, num, den),
        ...(e.from !== undefined ? { from: e.from } : {}),
        ...(e.to !== undefined ? { to: e.to } : {}),
        ...(e.fadeIn ? { fadeIn: e.fadeIn } : {}),
        ...(e.fadeOut ? { fadeOut: e.fadeOut } : {}),
        ...(e.loop ? { loop: e.loop } : {}),
        ...(e.disabled ? { disabled: true } : {}),
        ...(e.warp === false ? { warp: false } : {}),
      }));
      const dropped = droppedCount(out.length, c);
      return {
        line: `events add ${JSON.stringify(payload)}`,
        note:
          `${out.length} event${out.length > 1 ? "s" : ""} pasted` +
          (dropped ? ` — ${dropped} had no lane and were left` : ""),
      };
    },
    /** `selection delete` — one `events remove` naming each event the rectangle holds, so the lot is one Ctrl+Z. */
    splitLine: (sec) => {
      if (!proj) return { note: m["tl.sel.noProject"]() };
      const bps = proj.tempo / 60;
      const nothing = {
        note: m["tl.sel.nothingToSplit"](),
      };
      if (caretRow?.kind === "video") {
        const clips = caretRow.track.clips;
        // The shot on TOP at the playhead: the last in file order whose span holds it, the picture's own rule.
        for (let i = clips.length - 1; i >= 0; i--) {
          const c = clips[i];
          const next = clips[i + 1];
          const end =
            c.length > 0
              ? c.start + c.length
              : next
                ? next.start
                : Number.POSITIVE_INFINITY;
          if (sec >= c.start && sec < end)
            return (
              pictureToolLine("cut", {
                lane: caretRow.track.id,
                name: c.name || c.id || "on",
                start: c.start,
                end,
                at: sec,
              }) ?? nothing
            );
        }
        return nothing;
      }
      if (caretRow?.kind !== "track" || caretRow.track.generated)
        return nothing;
      const at = sec * bps;
      const c = caretRow.track.clips.find(
        (x) => at > x.start && (x.length <= 0 || at < x.start + x.length),
      );
      if (!c) return nothing;
      const tc = (b: number) =>
        beatsToPosition(b, proj.timeSigNumerator, proj.timeSigDenominator);
      return (
        toolLine("cut", {
          track: caretRow.track.id,
          name: c.name || c.id,
          start: c.start,
          length: c.length,
          at,
          tc: tc(c.start),
          atTc: tc(at),
        }) ?? nothing
      );
    },
    sequenceLine: () => {
      if (!proj) return { note: m["tl.sel.noProject"]() };
      const s = selRef.current;
      if (!s)
        return {
          note: m["tl.sel.selectPeriod"](),
        };
      const a = rowIndexOf(visRows, s.anchor.row);
      const b = rowIndexOf(visRows, s.head.row);
      if (a < 0 || b < 0) return { note: m["tl.sel.rectNoRow"]() };
      // The cells the rectangle covers, its last one included, as every rectangle verb reads it.
      const lo = Math.min(s.anchor.beat, s.head.beat);
      const hi = Math.max(s.anchor.beat, s.head.beat) + 1;
      // Sound lanes only, each once: a lane wired on two ports is one file.
      const lanes = [
        ...new Set(
          visRows
            .slice(Math.min(a, b), Math.max(a, b) + 1)
            .flatMap((r) =>
              r.kind === "track" && !r.track.generated
                ? [laneOf(r.track.id)]
                : [],
            ),
        ),
      ];
      if (!lanes.length) return { note: m["tl.sel.noLaneForSequence"]() };
      const num = proj.timeSigNumerator;
      const den = proj.timeSigDenominator;
      setSel(null);
      return {
        line: `sequence empty ${lanes.join(",")} ${beatsToPosition(lo, num, den)} ${beatsToPosition(hi, num, den)}`,
        note: m["tl.emptySequences"]({ lanes: lanes.join(", ") }),
      };
    },
    deleteLine: () => {
      if (!proj) return { note: m["tl.sel.noProject"]() };
      const num = proj.timeSigNumerator;
      const den = proj.timeSigDenominator;
      const s = selRef.current;
      // NO RECTANGLE: the placement under the caret, the same one `copy` would take.
      if (!s) {
        const c = clipUnderCaret;
        if (!c || caretRow?.kind !== "track" || caretRow.track.generated)
          return {
            note: m["tl.sel.nothingToDelete"](),
          };
        return {
          line: `event remove ${caretRow.track.id} ${beatsToPosition(c.start, num, den)}`,
          note: m["tl.sel.eventDeleted"](),
        };
      }
      // PICKED events: those placements and nothing else, whatever else starts in their beats — one `events remove`, one Ctrl+Z.
      if (s.clips) {
        setSel(null);
        const hits = s.clips.map((p) => ({
          track: p.trackId,
          start: beatsToPosition(p.start, num, den),
        }));
        return hits.length === 1
          ? {
              line: `event remove ${hits[0].track} ${hits[0].start}`,
              note: m["tl.sel.eventDeleted"](),
            }
          : {
              line: `events remove ${JSON.stringify(hits)}`,
              note: m["tl.sel.eventsDeleted"]({ n: hits.length }),
            };
      }
      const a = rowIndexOf(visRows, s.anchor.row);
      const b = rowIndexOf(visRows, s.head.row);
      if (a < 0 || b < 0) return { note: m["tl.sel.rectNoRow"]() };
      const lo = Math.min(s.anchor.beat, s.head.beat);
      const hi = Math.max(s.anchor.beat, s.head.beat) + 1;
      // The rule `copy` keeps: track rows only, and an event is in the rectangle when it STARTS there.
      const hits = visRows
        .slice(Math.min(a, b), Math.max(a, b) + 1)
        .flatMap((r) =>
          r.kind === "track" && !r.track.generated
            ? laneEvents(r)
                .events.filter(
                  (e) => e.start >= lo - 1e-9 && e.start < hi - 1e-9,
                )
                .map((e) => ({
                  track: r.track.id,
                  start: beatsToPosition(e.start, num, den),
                }))
            : [],
        );
      if (!hits.length) return { note: m["tl.sel.noEventInRect"]() };
      // The rectangle held what is gone: it is dropped, as a cut leaves nothing selected.
      setSel(null);
      return {
        line: `events remove ${JSON.stringify(hits)}`,
        note: m["tl.sel.eventsDeleted"]({ n: hits.length }),
      };
    },
  };
}
