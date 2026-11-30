import { parsePosition } from "@studio/k7-wasm/timecode";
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
import { type Row, type RowKey, rowIndexOf, rowKey } from "../../rows";
import type { Setter } from "../../state/overlaySlice";
import type { useVerbs } from "../../state/shellStore";
import type { TimelineMode } from "../../timelineMode";
import type { Tool } from "../../timelineTools";
import type { WebClip, WebProject } from "../../types";
import type { TimelineHandle } from "../TimelineTab";
import {
  type Caret,
  type Cell,
  FLASH_MS,
  LABEL,
  type Move,
  NATURAL,
  type Selection,
  type Viewport,
} from "./shared";

import { timelineEditLines } from "./timelineEditLines";

export interface UseTimelineHandleDeps {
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
      // A right-click's own copy and paste: the caret goes to the lane and the position, and the rectangle is dropped.
      placeCaret: (track, tc) => {
        const row = `track:${track}` as RowKey;
        if (!proj || rowIndexOf(visRows, row) < 0) return false;
        setSel(null);
        setCaret(
          clampCaret({
            row,
            beat: parsePosition(
              tc,
              proj.timeSigNumerator,
              proj.timeSigDenominator,
            ),
          }),
        );
        return true;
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
      ...timelineEditLines(d),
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
