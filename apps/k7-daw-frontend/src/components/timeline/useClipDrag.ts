// useClipDrag.ts — every pointer drag on a lane: moving a clip, resizing it by an edge, dragging a
// fade or a picture shot, and the click that covers a clip with the caret. The pointer half of Move
// mode: one state and one commit, so a drag and the keyboard cannot disagree.

import { moveOffset, snapMode, snapTo } from "@studio/k7-wasm/gesture";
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
import { useEdgeResize, useFadeDrag } from "../../hooks/useEdgeDrags";
import { useLatest } from "../../hooks/useLatest";
import { useVideoDrag } from "../../hooks/useVideoDrag";
import { m } from "../../paraglide/messages.js";
import type { RowKey } from "../../rows";
import type { useVerbs } from "../../state/shellStore";
import { crossfadePair, type Tool, toolLine } from "../../timelineTools";
import type { WebClip, WebProject, WebTrack, WebVideoTrack } from "../../types";
import { DRAG_SLOP, type VideoEdit } from "../../videoDrag";
import type { EditTarget } from "../ClipView";
import {
  type Cell,
  type Move,
  NATURAL,
  PX_PER_BEAT,
  type Selection,
  samePick,
} from "./shared";

interface UseClipDragDeps {
  clampCell: (c: Cell) => Cell;
  commitMoveRef: RefObject<() => void>;
  feedMove:
    | ((
        trackId: string,
        fromTc: string,
        toTc: string,
        toTrackId: string | undefined,
        live: boolean,
      ) => void)
    | undefined;
  feedTimecode: ((tc: string, live: boolean) => void) | undefined;
  follow: (press: { pointerId: number }, h: DragHandlers) => () => void;
  moveRef: RefObject<Move | null>;
  onFadeEvent:
    | ((
        trackId: string,
        fromTc: string,
        which: "fadeIn" | "fadeOut",
        lenTc: string,
      ) => void)
    | undefined;
  onMoveEvent:
    | ((
        trackId: string,
        fromTc: string,
        toTc: string,
        toTrackId?: string | undefined,
      ) => void)
    | undefined;
  onOpenClip: ((t: EditTarget) => void) | undefined;
  onResizeEvent:
    | ((
        trackId: string,
        fromTc: string,
        newStartTc: string,
        newEndTc: string,
      ) => void)
    | undefined;
  onToolLine: ((line: string) => void) | undefined;
  onVideoEdit: ((trackId: string, edits: VideoEdit[]) => void) | undefined;
  proj: WebProject | null;
  projRef: RefObject<WebProject | null>;
  readOnly: boolean;
  setMove: Dispatch<SetStateAction<Move | null>>;
  setSel: Dispatch<SetStateAction<Selection | null>>;
  setStatus: ReturnType<typeof useVerbs>["setStatus"];
  toolRef: RefObject<Tool>;
  videoTracks: WebVideoTrack[];
}

export function useClipDrag(d: UseClipDragDeps) {
  const {
    clampCell,
    commitMoveRef,
    feedMove,
    feedTimecode,
    follow,
    moveRef,
    onFadeEvent,
    onMoveEvent,
    onOpenClip,
    onResizeEvent,
    onToolLine,
    onVideoEdit,
    proj,
    projRef,
    readOnly,
    setMove,
    setSel,
    setStatus,
    toolRef,
    videoTracks,
  } = d;
  // --- dragging a clip with the mouse -------------------------------------------

  // The pointer half of Move mode: same state, same commitMove, same same-material rule on the target lane.
  const ppbRef = useRef(PX_PER_BEAT); // assigned during render, below
  /** The ruler's current UNIT in beats, assigned during render beside `ppbRef` and read on pointerdown — a drag snaps to it. */
  const unitRef = useRef(1);
  const dragRef = useRef<{
    x: number;
    y: number;
    ppb: number;
    /** The snap step, in beats — the ruler's unit at the moment of the grab. */
    unit: number;
    moved: boolean;
    // WHICH clip is under the press, carried here rather than read off `move`: a lane whose clip cannot be moved sets none.
    trackId: string;
    clipId: string;
  } | null>(null);

  // Hit-test the DOM for the lane under the cursor — rows have three heights, and a second copy would drift.
  const laneAtPoint = useCallback((cx: number, cy: number): WebTrack | null => {
    const el = document.elementFromPoint(cx, cy);
    const lane = el?.closest?.("[data-lane-track]");
    const id = lane?.getAttribute("data-lane-track");
    return id
      ? (projRef.current?.tracks.find((t) => t.id === id) ?? null)
      : null;
  }, []);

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

  // Resizing an event by its edge, kept apart from the move drag: a resize changes start AND length and never leaves the lane.
  const { resize, setResize, onResizeMove, commitResize } = useEdgeResize(
    proj,
    onResizeEvent,
    setStatus,
  );

  // --- dragging a FADE ----------------------------------------------------------

  /** A fade is a LENGTH from one end inwards — one number, capped at the clip's extent, with `orig` read at the grab. */
  const { fade, setFade, onFadeMove, commitFade } = useFadeDrag(
    proj,
    onFadeEvent,
    setStatus,
  );

  // --- dragging a PICTURE placement ---------------------------------------------

  // The ruler's drawn ticks (in beats) and the beats-per-second, assigned during render below and read on pointerdown.
  const ticksRef = useRef<number[]>([]);
  // …and the list itself, kept until what draws it changes (built far below, past an early return no hook may follow).
  const ticksCache = useRef<{ key: string; beats: number[] } | null>(null);
  const bpsRef = useRef(1);
  /** The three drags a shot takes, told apart by where the press landed — the left edge writes three fields (docs/picture.md). */
  const {
    vdrag,
    beginVideoDrag,
    onVideoDragMove,
    commitVideoDrag,
    cancelVideoDrag,
  } = useVideoDrag({
    toolRef,
    ppbRef,
    unitRef,
    bpsRef,
    ticksRef,
    videoTracks,
    onVideoEdit,
    onToolLine,
    setStatus,
  });

  // A live prop read from pointer callbacks that must not re-bind on every frame — as `commitMoveRef` does.
  const feedMoveRef = useLatest(feedMove);
  const feedTimecodeRef = useLatest(feedTimecode);

  // The move as `event move`'s four values, in ONE place, so a live drag and its release cannot disagree.
  const moveArgs = useCallback((m: Move) => {
    const p = projRef.current;
    if (!p) return null;
    const num = p.timeSigNumerator;
    const den = p.timeSigDenominator;
    return {
      trackId: m.trackId,
      fromTc: beatsToPosition(m.origStart, num, den),
      toTc: beatsToPosition(m.origStart + m.offset, num, den),
      toTrackId: m.toTrackId === m.trackId ? undefined : m.toTrackId,
    };
  }, []);

  const onClipDragMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragRef.current;
      const m = moveRef.current;
      if (!d || !m?.dragging) return;
      // Past the slop this is a drag, not a right-click — remembered so the release can swallow the context menu.
      if (
        Math.abs(e.clientX - d.x) > DRAG_SLOP ||
        Math.abs(e.clientY - d.y) > DRAG_SLOP
      )
        d.moved = true;
      /** On the RULER'S UNIT, read at the grab: the grid itself, Ctrl keeping the event's offset from it, Shift free (apps/k7-daw-wasm/gesture/src/snap.rs). */
      const offset = moveOffset(
        e.clientX - d.x,
        d.ppb,
        d.unit,
        m.origStart,
        snapMode(e),
      );
      const lane = laneAtPoint(e.clientX, e.clientY);
      // Where the event may LAND: a lane takes it when its matching output is wired, which `contentType` says in one word (apps/k7-daw-wasm/song/docs/trackModules.md).
      const src = projRef.current?.tracks.find((t) => t.id === m.trackId);
      const takes =
        src?.clips.find((c) => c.id === m.clipId)?.type === "midi"
          ? "notes"
          : "audio";
      const toTrackId =
        lane && !lane.generated && lane.contentType.includes(takes)
          ? lane.id
          : m.toTrackId;
      if (offset !== m.offset || toTrackId !== m.toTrackId) {
        const next = { ...m, offset, toTrackId };
        setMove(next);
        // …and if the bar is asking for this move, it reads the timecode under the pointer as the drag happens.
        const feed = feedMoveRef.current;
        const a = feed ? moveArgs(next) : null;
        if (feed && a) feed(a.trackId, a.fromTc, a.toTc, a.toTrackId, true);
      }
    },
    [laneAtPoint, moveArgs],
  );

  /** Put the caret ON the event that was clicked, covering it — the same `v` rectangle the keyboard builds, clamped to the zoomed view. */
  const coverClip = useCallback(
    (m: Pick<Move, "trackId" | "origStart" | "length">, add = false) => {
      const row: RowKey = `track:${m.trackId}`;
      const len = m.length > 0 ? m.length : NATURAL;
      const at = clampCell({ row, beat: Math.floor(m.origStart) });
      const pick = { trackId: m.trackId, start: m.origStart, length: len };
      // The event itself is selected, not the caret: a plain click picks it alone, Shift or Cmd adds or removes it.
      setSel((prev) => {
        const had = add ? (prev?.clips ?? []) : [];
        const there = had.some((p) => samePick(p, m.trackId, m.origStart));
        const clips = there
          ? had.filter((p) => !samePick(p, m.trackId, m.origStart))
          : [...had, pick];
        return clips.length ? { anchor: at, head: at, clips } : null;
      });
    },
    [clampCell],
  );

  coverClipRef.current = coverClip;

  // When a click last opened a clip: the split it causes can shift the lanes, so a double-click's second press may land on bare lane.
  const clipOpenedAt = useRef(0);

  const endClipDrag = useCallback(() => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    // Answering the bar is NOT committing, and it comes BEFORE the click branch: a click is how you say WHICH clip.
    const feed = feedMoveRef.current;
    const mv = moveRef.current;
    if (feed && mv) {
      const a = moveArgs(mv);
      if (a) feed(a.trackId, a.fromTc, a.toTc, a.toTrackId, false);
      setMove(null);
      setStatus(m["status.timeline.moveFed"]());
      return;
    }
    // A press that never passed the slop is a CLICK: it selects the clip, and only a DOUBLE-click opens it (docs/timeline.md).
    if (!d.moved && mv) {
      coverClip(mv);
      setMove(null);
      return;
    }
    commitMoveRef.current();
  }, [moveArgs, setStatus, coverClip]);

  /** The browser took the gesture away — a system swipe, palm rejection: the clip goes back, and nothing is written. */
  const cancelClipDrag = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setMove(null);
  }, []);

  /** A clip's double-click: its contents in the event panel. */
  const openClip = useCallback(
    (e: React.MouseEvent, c: WebClip, track: string) => {
      const p = projRef.current;
      if (!p) return;
      e.stopPropagation();
      clipOpenedAt.current = performance.now();
      onOpenClip?.({ kind: "clip", project: p, clip: c, track });
    },
    [onOpenClip],
  );

  /** The frozen lane's authored MIDI clip under the pointer — or its first, when the press falls between two. */
  const openFrozenNotes = useCallback(
    (e: React.MouseEvent, track: WebTrack, c: WebClip) => {
      const p = projRef.current;
      const midi = (track.frozenMaterial ?? []).filter(
        (m) => m.type === "midi",
      );
      if (!p || !midi.length) return;
      e.stopPropagation();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const at =
        c.start + (e.clientX - r.left) / Math.max(1e-6, ppbRef.current);
      const hit =
        midi.find(
          (m) =>
            m.start <= at && at < m.start + (m.length > 0 ? m.length : NATURAL),
        ) ?? midi[0];
      clipOpenedAt.current = performance.now();
      onOpenClip?.({ kind: "clip", project: p, clip: hit, track: track.id });
    },
    [onOpenClip],
  );

  // Drop the clip as an `event move` between 1-based timecodes; a zero net move just cancels. See docs/timeline.md.
  const commitMove = useCallback(() => {
    const mv = moveRef.current;
    if (!mv || !proj) {
      setMove(null);
      return;
    }
    // A drop on another lane is a move even when the beat didn't change.
    if (Math.abs(mv.offset) < 1e-6 && mv.toTrackId === mv.trackId) {
      setMove(null);
      setStatus(m["status.timeline.moveUnchanged"]());
      return;
    }
    const num = proj.timeSigNumerator;
    const den = proj.timeSigDenominator;
    const fromTc = beatsToPosition(mv.origStart, num, den);
    const toTc = beatsToPosition(mv.origStart + mv.offset, num, den);
    // HELD, not cleared: clearing here draws the clip back at its old start for the whole write-and-reload round trip.
    setMove({ ...mv, dragging: false, pending: true });
    onMoveEvent?.(
      mv.trackId,
      fromTc,
      toTc,
      mv.toTrackId === mv.trackId ? undefined : mv.toTrackId,
    );
  }, [proj, onMoveEvent, setStatus]);
  commitMoveRef.current = commitMove;

  return {
    ppbRef,
    unitRef,
    dragRef,
    beginClipDrag,
    resize,
    setResize,
    onResizeMove,
    commitResize,
    fade,
    setFade,
    onFadeMove,
    commitFade,
    ticksRef,
    ticksCache,
    bpsRef,
    vdrag,
    beginVideoDrag,
    onVideoDragMove,
    commitVideoDrag,
    cancelVideoDrag,
    feedTimecodeRef,
    onClipDragMove,
    clipOpenedAt,
    endClipDrag,
    cancelClipDrag,
    openClip,
    openFrozenNotes,
    commitMove,
  };
}
