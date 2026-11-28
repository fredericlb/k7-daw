// useTimelineHandle.ts — the handle the shell's commands drive: selection, zoom, fit, steps, copy, paste,
// delete, split, sequences and the header toggles. Read at call time off the drawn rows, so it
// acts on what is on screen.

import {
  copyEvents,
  droppedCount,
  pasteEvents,
} from "@studio/k7-wasm/clipboard";
import { beatsToPosition } from "@studio/k7-wasm/timecode";
import { adjacentTick } from "@studio/ui-timeline/ticks";
import type { Ref } from "react";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useEffect,
  useImperativeHandle,
} from "react";
import { m } from "../../paraglide/messages.js";
import { laneOf, type Row, rowIndexOf, rowKey } from "../../rows";
import type { Setter } from "../../state/overlaySlice";
import type { useVerbs } from "../../state/shellStore";
import type { TimelineMode } from "../../timelineMode";
import { pictureToolLine, type Tool, toolLine } from "../../timelineTools";
import type { WebClip, WebProject } from "../../types";
import type { TimelineHandle } from "../TimelineTab";
import {
  type Caret,
  type Cell,
  FLASH_MS,
  LABEL,
  laneEvents,
  type Move,
  NATURAL,
  type Selection,
  samePick,
  type Viewport,
} from "./shared";

interface UseTimelineHandleDeps {
  beatLo: number;
  bpsRef: RefObject<number>;
  caret: Caret;
  caretRow: Row | undefined;
  clampCaret: (c: Caret) => Caret;
  clampCell: (c: Cell) => Cell;
  clipUnderCaret: WebClip | null;
  fitRef: RefObject<{ depth: number } | null>;
  flashTimer: RefObject<ReturnType<typeof setTimeout> | undefined>;
  lanesLocked: boolean;
  loop: { lo: number; hi: number } | null;
  mode: TimelineMode;
  moveRef: RefObject<Move | null>;
  onSeek: ReturnType<typeof useVerbs>["seek"];
  onSetLoop: ReturnType<typeof useVerbs>["setLoop"];
  onView: (v: {
    mode: TimelineMode;
    tool: Tool;
    selecting: boolean;
    zoomed: boolean;
    loop: boolean;
    expanded: boolean;
  }) => void;
  proj: WebProject | null;
  ref: Ref<TimelineHandle> | undefined;
  scrollRef: RefObject<HTMLDivElement | null>;
  sel: Selection | null;
  selRef: RefObject<Selection | null>;
  setCaret: Dispatch<SetStateAction<Caret>>;
  setExpanded: Setter<boolean>;
  setFlash: Dispatch<SetStateAction<string | null>>;
  setLoop: Dispatch<SetStateAction<{ lo: number; hi: number } | null>>;
  setMove: Dispatch<SetStateAction<Move | null>>;
  setSel: Dispatch<SetStateAction<Selection | null>>;
  setShowAutomation: Setter<boolean>;
  setStatus: ReturnType<typeof useVerbs>["setStatus"];
  setTool: Setter<Tool>;
  setZoom: Dispatch<SetStateAction<Viewport[]>>;
  ticksRef: RefObject<number[]>;
  toggleRuler: () => void;
  tool: Tool;
  visRows: Row[];
  wantExpanded: boolean;
  zoom: Viewport[];
  zoomRef: RefObject<Viewport[]>;
}

export function useTimelineHandle(d: UseTimelineHandleDeps) {
  const {
    beatLo,
    bpsRef,
    caret,
    caretRow,
    clampCaret,
    clampCell,
    clipUnderCaret,
    fitRef,
    flashTimer,
    lanesLocked,
    loop,
    mode,
    moveRef,
    onSeek,
    onSetLoop,
    onView,
    proj,
    ref,
    scrollRef,
    sel,
    selRef,
    setCaret,
    setExpanded,
    setFlash,
    setLoop,
    setMove,
    setSel,
    setShowAutomation,
    setStatus,
    setTool,
    setZoom,
    ticksRef,
    toggleRuler,
    tool,
    visRows,
    wantExpanded,
    zoom,
    zoomRef,
  } = d;
  // --- what the shell's select/zoom commands drive ---------------------------------

  useImperativeHandle(
    ref,
    (): TimelineHandle => ({
      // v: caret ⇄ rectangle. From a label it starts at the view's first beat — a label is not a position in the lane.
      toggleSelect: () => {
        const s = selRef.current;
        if (s) {
          setSel(null);
          setCaret(clampCaret(s.head));
          return;
        }
        if (!caretRow) return;
        const at = clampCell({
          row: caret.row,
          beat: caret.beat === LABEL ? beatLo : caret.beat,
        });
        setSel({ anchor: at, head: at });
      },
      // z: the rectangle becomes the view and is consumed — what you framed IS the timeline now.
      zoomIn: () => {
        const s = selRef.current;
        if (!s) {
          setStatus(m["status.timeline.noSelectionToZoom"]());
          return;
        }
        const a = rowIndexOf(visRows, s.anchor.row);
        const b = rowIndexOf(visRows, s.head.row);
        if (a < 0 || b < 0) return;
        setZoom((z) => [
          ...z,
          {
            beatStart: Math.min(s.anchor.beat, s.head.beat),
            beatEnd: Math.max(s.anchor.beat, s.head.beat),
            rowFrom: rowKey(visRows[Math.min(a, b)]),
            rowTo: rowKey(visRows[Math.max(a, b)]),
          },
        ]);
        setSel(null);
      },
      // shift+z: back out one level. A selection belongs to the view it was drawn in, so leaving that view drops it.
      zoomOut: () => {
        fitRef.current = null;
        setSel(null);
        setZoom((z) => z.slice(0, -1));
      },
      // 0: all the way back to the song.
      zoomReset: () => {
        fitRef.current = null;
        setSel(null);
        setZoom([]);
      },
      // The edited clip, centred, a quarter of its length clear either side, flashed; a second Fit takes that zoom back.
      frameClip: ({ track, id, start, length }) => {
        if (fitRef.current?.depth === zoomRef.current.length) {
          fitRef.current = null;
          setSel(null);
          setZoom((z) => z.slice(0, -1));
          return;
        }
        const len = length > 0 ? length : NATURAL;
        const pad = Math.max(len / 4, 1);
        if (!visRows.length) return;
        setSel(null);
        fitRef.current = { depth: zoomRef.current.length + 1 };
        setFlash(`${track ?? ""}/${id}`);
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlash(null), FLASH_MS);
        // The lane comes on screen once the zoomed rows are drawn.
        requestAnimationFrame(() => {
          const sel = track ? `[data-lane-track="${CSS.escape(track)}"]` : "";
          const lane = sel ? scrollRef.current?.querySelector(sel) : null;
          lane?.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
        setZoom((z) => [
          ...z,
          {
            beatStart: Math.max(0, start - pad),
            beatEnd: start + len + pad,
            rowFrom: rowKey(visRows[0]),
            rowTo: rowKey(visRows[visRows.length - 1]),
          },
        ]);
      },
      // t: seek the transport to the caret's beat. On a label there is nowhere to send it, so the key goes quiet.
      seekToCaret: () => {
        if (!proj || caret.beat === LABEL) return;
        onSeek?.((caret.beat * 60) / proj.tempo);
      },
      stepTarget: (sec, dir) => {
        const bps = bpsRef.current;
        const to = adjacentTick(ticksRef.current, sec * bps, dir);
        return to === null ? null : to / bps;
      },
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
      // shift+L: the selection becomes the loop region, spanning [lo, hi+1) so the last selected cell is inside it.
      toggleLoop: () => {
        const s = selRef.current;
        if (s && proj) {
          const lo = Math.min(s.anchor.beat, s.head.beat);
          const hi = Math.max(s.anchor.beat, s.head.beat);
          setLoop({ lo, hi });
          setSel(null);
          onSetLoop?.(
            (lo * 60) / proj.tempo,
            ((hi + 1) * 60) / proj.tempo,
            true,
          );
          return;
        }
        if (loop) {
          setLoop(null);
          onSetLoop?.(0, 0, false);
        }
      },
      // m on a clip: pick up the placement under the caret. Cancels any selection — the arrows can only drive one mode.
      startMove: () => {
        if (moveRef.current && !moveRef.current.pending) return; // already carrying one
        if (!caretRow || caretRow.kind !== "track" || caret.beat === LABEL)
          return;
        // A generated lane's clips are the scheduler's look-ahead, backed by no file — there is no `start:` to rewrite.
        if (caretRow.track.generated) return;
        const c = clipUnderCaret;
        if (!c) return;
        if (c.frozen) return; // a render, not a placement — see the pointer path above
        setSel(null);
        setMove({
          trackId: caretRow.track.id,
          clipId: c.id,
          origStart: c.start,
          length: c.length,
          name: c.name || c.id,
          offset: 0,
          toTrackId: caretRow.track.id,
        });
        setStatus(m["status.timeline.moving"]({ name: c.name || c.id }));
      },
      // The clock button: bars ⇄ seconds. Both units read the SAME grid — see docs/picture.md.
      toggleRuler,
      // The height button: tall lanes draw each clip's waveform or notes.
      toggleLanes: () => {
        if (!lanesLocked) setExpanded((v) => !v);
      },
      toggleAutomation: () => setShowAutomation((v) => !v),
      // Picking up a tool drops the rectangle: the two are different questions, and a press is about to mean something else.
      setTool: (t) => {
        setTool(t);
        if (t !== "pointer") setSel(null);
      },
    }),
    [
      caret,
      caretRow,
      clampCaret,
      clampCell,
      beatLo,
      visRows,
      setStatus,
      proj,
      onSeek,
      loop,
      onSetLoop,
      clipUnderCaret,
      lanesLocked,
      toggleRuler,
    ],
  );

  useEffect(
    () =>
      onView({
        mode,
        tool,
        selecting: !!sel,
        zoomed: zoom.length > 0,
        loop: !!loop,
        expanded: wantExpanded,
      }),
    [mode, tool, sel, zoom, loop, wantExpanded, onView],
  );
}
