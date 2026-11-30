// TrackLane.tsx — a sound lane's strip over the beats: the pointer's selection, the armed tint, the
// caret cell, its clips, the take growing on it and the drop mark. The pane's drags hit-test it
// by `data-lane-track`.

import {
  type PendingEdit,
  pendingClips,
  pendingSplitAt,
} from "@studio/k7-wasm/edit";
import type { DragHandlers } from "@studio/ui/lib/pointer";
import { cn } from "@studio/ui/lib/utils";
import { holdToArm } from "@studio/ui-timeline/hold";
import type {
  Dispatch,
  JSX,
  ReactElement,
  RefObject,
  SetStateAction,
} from "react";
import {
  type Instances,
  isFirstPlacement,
  materialOf,
} from "../../clipInstances";
import { clipLoop, placedRepeats } from "../../clipLoop";
import type { MenuCtx } from "../../contextMenu";
import type { HistoryMark } from "../../historyMarks";
import type { EdgeResize, FadeDrag } from "../../hooks/useEdgeDrags";
import { m } from "../../paraglide/messages.js";
import { HATCH, type RowKey } from "../../rows";
import type { WebClip, WebProject, WebTrack } from "../../types";
import { openPositionMenu } from "./laneMenu";
import { RecordingClip } from "./RecordingClip";
import {
  type Caret,
  type Cell,
  clipState,
  DBLCLICK_MS,
  DROP_LANE,
  LABEL,
  MIN_EVENT_PX,
  MIN_LOOP_GLYPH_PX,
  type Move,
  NATURAL,
  type Selection,
  UNDER_NAMES,
} from "./shared";
import { TrackClip } from "./TrackClip";

interface TrackLaneDeps {
  armed: boolean;
  armedIds: string[];
  beatHi: number;
  beatLo: number;
  beginClipDrag: (
    e: React.PointerEvent,
    track: WebTrack,
    c: WebProject["tracks"][0]["clips"][0],
  ) => void;
  cancelClipDrag: () => void;
  caret: Caret;
  clampCaret: (c: Caret) => Caret;
  clampCell: (c: Cell) => Cell;
  clipOpenedAt: RefObject<number>;
  clipUnderCaret: WebClip | null;
  commitFade: () => void;
  commitResize: () => void;
  dragRef: RefObject<{
    x: number;
    y: number;
    ppb: number;
    unit: number;
    moved: boolean;
    trackId: string;
    clipId: string;
  } | null>;
  dropAt: { lane: string; beat: number } | null;
  dropMark: (lane: string) => JSX.Element | null;
  endClipDrag: () => void;
  envProject: {
    tempo: number;
    timeSigNumerator: number;
    timeSigDenominator: number;
  };
  expanded: boolean;
  fade: FadeDrag | null;
  flash: string | null;
  focus: { clip: WebClip; track: string } | null;
  follow: (press: { pointerId: number }, h: DragHandlers) => () => void;
  inSel: boolean;
  instances: Map<string, Instances>;
  kinOfCaret: string | null;
  labelled: boolean;
  laneName: (token: string) => string;
  laneW: number;
  /** A loop region is set: the position's menu then offers to clear it. */
  loopOn: boolean;
  mark: HistoryMark | null;
  midiTake: { lane: string; from: number } | null;
  move: Move | null;
  onClipDragMove: (e: React.PointerEvent) => void;
  onContextMenu: (ctx: MenuCtx, x: number, y: number) => void;
  onEmptyClick: (() => void) | undefined;
  onFadeMove: (e: React.PointerEvent) => void;
  onResizeMove: (e: React.PointerEvent) => void;
  onRow: boolean;
  openClip: (e: React.MouseEvent, c: WebClip, track: string) => void;
  openFrozenNotes: (e: React.MouseEvent, track: WebTrack, c: WebClip) => void;
  pendingEdits: readonly PendingEdit[];
  ppb: number;
  proj: WebProject;
  readOnly: boolean;
  resize: EdgeResize | null;
  ri: number;
  rolling: boolean;
  rowH: number;
  rowNear: (ri: number, h: number) => boolean;
  sel: Selection | null;
  selBox: {
    rowLo: number;
    rowHi: number;
    beatLo: number;
    beatHi: number;
  } | null;
  selRange: { tracks: string; from: string; to: string } | null;
  selSlice: (b: { beatLo: number; beatHi: number }) => ReactElement;
  setCaret: Dispatch<SetStateAction<Caret>>;
  setFade: Dispatch<SetStateAction<FadeDrag | null>>;
  setOpenTimeline: Dispatch<SetStateAction<string | null>>;
  setResize: Dispatch<SetStateAction<EdgeResize | null>>;
  setSel: Dispatch<SetStateAction<Selection | null>>;
  t: WebTrack;
  takeCountInBeats: number;
  takeStartBeat: number;
  unitRef: RefObject<number>;
  x: (beat: number) => number;
  xNear: (left: number, w: number) => boolean;
}

export function TrackLane(d: TrackLaneDeps) {
  const {
    armed,
    armedIds,
    beatHi,
    beatLo,
    beginClipDrag,
    cancelClipDrag,
    caret,
    clampCaret,
    clampCell,
    clipOpenedAt,
    clipUnderCaret,
    commitFade,
    commitResize,
    dragRef,
    dropAt,
    dropMark,
    endClipDrag,
    envProject,
    expanded,
    fade,
    flash,
    focus,
    follow,
    inSel,
    instances,
    kinOfCaret,
    labelled,
    laneName,
    laneW,
    loopOn,
    mark,
    midiTake,
    move,
    onClipDragMove,
    onContextMenu,
    onEmptyClick,
    onFadeMove,
    onResizeMove,
    onRow,
    openClip,
    openFrozenNotes,
    pendingEdits,
    ppb,
    proj,
    readOnly,
    resize,
    ri,
    rolling,
    rowH,
    rowNear,
    sel,
    selBox,
    selRange,
    selSlice,
    setCaret,
    setFade,
    setOpenTimeline,
    setResize,
    setSel,
    t,
    takeCountInBeats,
    takeStartBeat,
    unitRef,
    x,
    xNear,
  } = d;
  return (
    <>
      {/* overflow-hidden because a zoom puts out-of-view clips at negative offsets, which would spill across the gutter. */}
      <div
        // Hit-tested by a clip drag (laneAtPoint), rather than re-deriving row geometry there.
        data-lane-track={t.id}
        /** A click on the BARE lane: it puts the caret there, and `dragRef` is the test, since clips bubble to here. */
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (dragRef.current) return; // a clip took this press
          const rect = e.currentTarget.getBoundingClientRect();
          const cellAt = (cx: number) =>
            Math.max(
              beatLo,
              Math.min(beatHi, Math.floor(beatLo + (cx - rect.left) / ppb)),
            );
          /** Draw the `v` rectangle from `anchor` and let this pointer steer its head — shift-press for a mouse, hold-then-drag for a finger. */
          const drawRange = (anchor: Cell) => {
            setSel({
              anchor,
              head: clampCell({
                row: `track:${t.id}` as RowKey,
                beat: cellAt(e.clientX),
              }),
            });
            const onSelMove = (ev: PointerEvent) => {
              // The head's row comes off the rows' own DOM (data-sel-row): rows have three heights, and a second copy would drift.
              const key = document
                .elementFromPoint(ev.clientX, ev.clientY)
                ?.closest?.("[data-sel-row]")
                ?.getAttribute("data-sel-row") as RowKey | null;
              // A move that lands in the same cell keeps the same selection, and re-renders nothing.
              setSel((s) => {
                if (!s) return s;
                const head = clampCell({
                  row: key ?? s.head.row,
                  beat: cellAt(ev.clientX),
                });
                return head.row === s.head.row && head.beat === s.head.beat
                  ? s
                  : { ...s, head, clip: undefined };
              });
            };
            // The rectangle stays as drawn on a release or a cancel alike; only the pointer stops steering it.
            follow(e, { move: onSelMove });
          };
          /** Shift: the caret GROWS into the `v` rectangle — the same Selection the keyboard's `v` builds, and it works over a clip too. */
          if (e.shiftKey) {
            drawRange(
              sel
                ? sel.anchor
                : clampCell({
                    row: caret.row,
                    beat: caret.beat === LABEL ? beatLo : caret.beat,
                  }),
            );
            return;
          }
          if (e.target !== e.currentTarget) return;
          const beat = Math.floor(beatLo + (e.clientX - rect.left) / ppb);
          setSel(null);
          setCaret(clampCaret({ row: `track:${t.id}` as RowKey, beat }));
          // The second press of the double-click that opened a clip is not a click on nothing.
          if (performance.now() - clipOpenedAt.current > DBLCLICK_MS)
            onEmptyClick?.();
          // A finger holds on an empty cell, then drags: that draws the range (@studio/ui-timeline/hold).
          if (e.pointerType === "touch")
            holdToArm(e, {
              arm: () =>
                drawRange(
                  clampCell({
                    row: `track:${t.id}` as RowKey,
                    beat: cellAt(e.clientX),
                  }),
                ),
            });
        }}
        // Right-click the bare lane → the menu of that POSITION; a clip stops this so its own wins (laneMenu.ts).
        onContextMenu={(e) =>
          openPositionMenu(e, {
            t,
            beatLo,
            ppb,
            proj,
            selRange,
            loopOn,
            onContextMenu,
          })
        }
        className={cn(
          "relative overflow-hidden",
          // The lane a dragged clip would land on, while it is a legal target.
          move?.dragging &&
            move.toTrackId === t.id &&
            move.trackId !== t.id &&
            DROP_LANE,
          dropAt?.lane === t.id && DROP_LANE,
          mark?.lanes.has(t.id) && "bg-warn/15",
          UNDER_NAMES,
        )}
        style={{ width: laneW }}
      >
        {/* record-armed: the whole lane goes red, at the bottom of the stack, off the engine's state frame rather than the project. */}
        {armed && (
          <div className="pointer-events-none absolute inset-0 bg-arm/25" />
        )}
        {dropMark(t.id)}
        {/* caret cell — gone while the label is selected, and while a rectangle is being drawn, the rectangle BEING the caret then. */}
        {onRow && !labelled && !selBox && (
          <div
            // pointer-events-none: it is a mark, not a target, so a press on it reads as a press on the bare lane.
            className="pointer-events-none absolute top-0 h-full bg-primary/25 outline outline-1 outline-primary"
            style={{ left: x(caret.beat), width: ppb }}
          />
        )}
        {inSel && selBox && selSlice(selBox)}
        {/* A generated lane carries only the scheduler's look-ahead, rewritten every tick, so it is hatched rather than drawn. */}
        {t.generated ? (
          <div
            title={m["tl.generatedTitle"]({ name: t.name })}
            className="pointer-events-none absolute inset-0 text-fg-2/30"
            style={{ backgroundImage: HATCH }}
          />
        ) : (
          <>
            {/* The take growing on its lane: nothing on disk names it yet, so it is drawn from the transport and replaced on Stop. */}
            {midiTake?.lane === t.id ? (
              <RecordingClip
                tempo={proj.tempo}
                startBeat={midiTake.from}
                countInBeats={0}
                beatLo={beatLo}
                beatHi={beatHi}
                ppb={ppb}
              />
            ) : (
              rolling &&
              armedIds.includes(t.id) && (
                <RecordingClip
                  tempo={proj.tempo}
                  startBeat={takeStartBeat}
                  countInBeats={takeCountInBeats}
                  beatLo={beatLo}
                  beatHi={beatHi}
                  ppb={ppb}
                />
              )
            )}
            {/* The move ghost: where the clip was picked up, on its own lane only, gone the instant the move commits or cancels. */}
            {move && move.trackId === t.id && (
              <div
                className="pointer-events-none absolute top-1 h-[calc(100%-8px)] rounded border border-dashed border-primary/70 bg-primary/5"
                style={{
                  left: x(move.origStart),
                  width: Math.max(
                    ppb,
                    (move.length > 0 ? move.length : NATURAL) * ppb,
                  ),
                }}
              />
            )}
            {/* The resize ghost: where the event stood when its edge was grabbed, in the move ghost's outline — one gesture language. */}
            {resize && resize.trackId === t.id && (
              <div
                className="pointer-events-none absolute top-1 h-[calc(100%-8px)] rounded border border-dashed border-primary/70 bg-primary/5"
                style={{
                  left: x(resize.origStart),
                  width: Math.max(
                    ppb,
                    (resize.origEnd - resize.origStart) * ppb,
                  ),
                }}
              />
            )}
            {/* The lane as the commands just sent leave it: removed, muted, shifted — before the round trip. */}
            {pendingClips(t.id, t.clips, pendingEdits).map((c, i) => {
              const splitAt = pendingSplitAt(t.id, c.start, pendingEdits);
              const w = (c.length > 0 ? c.length : NATURAL) * ppb;
              // A clip whose content loops to fill its length: flagged, so the repeats aren't mistaken for one long take.
              const looping = (c.loopEnd ?? 0) > (c.loopStart ?? 0);
              // …and WHERE it starts over: the marks come off `passes`, so a MIDI clip stating its window draws none (clipLoop.ts).
              const loop = clipLoop(c);
              const loopMarks = loop ? placedRepeats(loop, ppb) : [];
              // A glyph needs room the bare rule does not; `MIN_LOOP_GLYPH_PX` is where it stops being a glyph and starts being grit.
              const loopGlyphs = !!loop && loop.win * ppb >= MIN_LOOP_GLYPH_PX;
              // A time-stretched clip gets a countdown-timer icon, CROSSED when this event has declined the map (`event status warp`).
              const stretched = !!c.warped;
              const unwarped = !!c.warpOff;
              /** The same material, placed elsewhere too: `ghost` marks every placement but the earliest, and `kin` lights the rest from the caret. */
              const inst = instances.get(materialOf(c));
              const ghost =
                (inst?.n ?? 1) > 1 && !isFirstPlacement(inst, t.id, c.start);
              const state = clipState(
                looping,
                stretched,
                unwarped,
                ghost,
                inst?.n ?? 1,
              );
              const kin =
                !!kinOfCaret &&
                materialOf(c) === kinOfCaret &&
                c !== focus?.clip;
              // Is THIS placement the one being moved? Pinned by track + original start, since an id can sit at several beats.
              const moving =
                !!move &&
                move.trackId === t.id &&
                c.id === move.clipId &&
                Math.abs(c.start - move.origStart) < 1e-6;
              // Is THIS placement the one being resized? Same pinning as the move.
              const resizing =
                !!resize &&
                resize.trackId === t.id &&
                c.id === resize.clipId &&
                Math.abs(c.start - resize.origStart) < 1e-6;
              const drawStart = resizing
                ? resize.start
                : moving
                  ? move.origStart + move.offset
                  : c.start;
              // Dragging either edge changes the WIDTH too, unlike a move.
              const drawW = resizing ? (resize.end - resize.start) * ppb : w;
              // Off screen and not in hand: nothing to draw — see ClipWindow.
              if (
                !moving &&
                !resizing &&
                !(
                  rowNear(ri, rowH) &&
                  xNear(x(drawStart), Math.max(MIN_EVENT_PX, drawW))
                )
              )
                return null;
              return (
                <TrackClip
                  key={`${c.id}-${i}`}
                  {...{
                    beginClipDrag,
                    c,
                    cancelClipDrag,
                    clipUnderCaret,
                    commitFade,
                    commitResize,
                    drawStart,
                    drawW,
                    endClipDrag,
                    envProject,
                    expanded,
                    fade,
                    flash,
                    ghost,
                    i,
                    kin,
                    laneName,
                    loopGlyphs,
                    loopMarks,
                    mark,
                    move,
                    moving,
                    onClipDragMove,
                    onContextMenu,
                    onFadeMove,
                    onResizeMove,
                    openClip,
                    openFrozenNotes,
                    ppb,
                    proj,
                    readOnly,
                    resizing,
                    sel,
                    selRange,
                    setFade,
                    setOpenTimeline,
                    setResize,
                    splitAt,
                    state,
                    stretched,
                    t,
                    unitRef,
                    unwarped,
                    x,
                  }}
                />
              );
            })}
          </>
        )}
      </div>
    </>
  );
}
