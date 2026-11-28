// TrackRow.tsx — a sound lane's row: its header with mute, solo and arm, its clips with their edges and
// fades, the take growing on it and its rectangle. A plain component, not memoised: its gestures
// close over the pane's scale, which every drag frame rebuilds.

import {
  type PendingEdit,
  pendingClips,
  pendingSplitAt,
} from "@studio/k7-wasm/edit";
import { trackLabel } from "@studio/k7-wasm/track";
import type { DragHandlers } from "@studio/ui/lib/pointer";
import { cn } from "@studio/ui/lib/utils";
import type { TrackToggleKind } from "@studio/ui/track-toggle";
import { holdToArm } from "@studio/ui-timeline/hold";
import type { Dispatch, JSX, SetStateAction } from "react";
import type { Instances } from "../../clipInstances";
import { isFirstPlacement, materialOf } from "../../clipInstances";
import { clipLoop, placedRepeats } from "../../clipLoop";
import type { HistoryMark } from "../../historyMarks";
import type { Eff } from "../../laneMix";
import { m } from "../../paraglide/messages.js";
import {
  HATCH,
  type LaneFamily,
  laneOf,
  type Row,
  type RowKey,
  rowKey,
} from "../../rows";
import type { useVerbs } from "../../state/shellStore";
import { TrackIcon, trackIcon } from "../../trackIcons";
import type {
  WebAutomationLane,
  WebClip,
  WebProject,
  WebTimeline,
  WebTrack,
} from "../../types";
import { GROW } from "./grow";
import { LaneAlternative } from "./LaneAlternative";
import { LaneChip } from "./LaneChip";
import { LaneMeter } from "./LaneMeter";
import { LaneToggle } from "./LaneToggle";
import { LaneVstFreeze } from "./LaneVstFreeze";
import { LaneWarning } from "./LaneWarning";
import type { laneDrop } from "./laneDrop";
import { RecordingClip } from "./RecordingClip";
import {
  type Caret,
  type Cell,
  clipState,
  controlLabel,
  DBLCLICK_MS,
  DROP_LANE,
  DROP_ROW,
  GRAB_ROW,
  GUTTER_STICKY,
  LABEL,
  LABEL_SELECTED,
  MIN_EVENT_PX,
  MIN_LOOP_GLYPH_PX,
  type Move,
  NATURAL,
  type Selection,
  UNDER_NAMES,
} from "./shared";
import { TrackClip } from "./TrackClip";
import type { useClipDrag } from "./useClipDrag";
import type { useTimelineStatus } from "./useTimelineStatus";

interface TrackRowDeps {
  GUTTER: number;
  alt: { alternatives: string[]; alternative: string } | undefined;
  armed: boolean;
  armedIds: string[];
  beatHi: number;
  beatLo: number;
  beginClipDrag: ReturnType<typeof useClipDrag>["beginClipDrag"];
  cancelClipDrag: ReturnType<typeof useClipDrag>["cancelClipDrag"];
  caret: Caret;
  clampCaret: (c: Caret) => Caret;
  clampCell: (c: Cell) => Cell;
  clipOpenedAt: ReturnType<typeof useClipDrag>["clipOpenedAt"];
  clipUnderCaret: WebClip | null;
  commitFade: ReturnType<typeof useClipDrag>["commitFade"];
  commitResize: ReturnType<typeof useClipDrag>["commitResize"];
  dragRef: ReturnType<typeof useClipDrag>["dragRef"];
  dropAt: { lane: string; beat: number } | null;
  dropMark: ReturnType<typeof laneDrop>["dropMark"];
  eff: Eff;
  endClipDrag: ReturnType<typeof useClipDrag>["endClipDrag"];
  envProject: {
    tempo: number;
    timeSigNumerator: number;
    timeSigDenominator: number;
  };
  expanded: boolean;
  fade: ReturnType<typeof useClipDrag>["fade"];
  flash: string | null;
  focus: { clip: WebClip; track: string } | null;
  follow: (press: { pointerId: number }, h: DragHandlers) => () => void;
  gutterProps: (row: Row) => {
    onPointerDown: (e: React.PointerEvent) => void;
    onClick: (e: React.MouseEvent) => void;
    onDoubleClick: () => void;
  };
  iconAside: boolean;
  inSel: boolean;
  instances: Map<string, Instances>;
  isMobile: boolean;
  kinOfCaret: string | null;
  labelled: boolean;
  laneName: (token: string) => string;
  laneNodes:
    | {
        alternatives?:
          | Record<string, { alternatives: string[]; alternative: string }>
          | undefined;
        frozen?: Record<string, "at" | "inside"> | undefined;
        autoFrozen?: Record<string, string> | undefined;
        autoFreezeWaiting?: Record<string, string> | undefined;
        automation?: Record<string, WebAutomationLane[]> | undefined;
      }
    | undefined;
  laneW: number;
  mark: HistoryMark | null;
  midiTake: { lane: string; from: number } | null;
  move: Move | null;
  msa: [TrackToggleKind, boolean][];
  msaLine: boolean;
  onClipDragMove: ReturnType<typeof useClipDrag>["onClipDragMove"];
  onContextMenu: ReturnType<typeof useVerbs>["openContextMenu"];
  onEmptyClick: (() => void) | undefined;
  onFadeMove: ReturnType<typeof useClipDrag>["onFadeMove"];
  onNodeMenu:
    | ((
        n: {
          module?: string | undefined;
          alternatives?: string[] | undefined;
          alternative?: string | undefined;
          frozen?: "at" | "inside" | undefined;
        },
        at: { x: number; y: number },
      ) => void)
    | undefined;
  onProblems: (() => void) | undefined;
  onReorder:
    | ((family: LaneFamily, lane: string, target: string) => void)
    | undefined;
  onResizeMove: ReturnType<typeof useClipDrag>["onResizeMove"];
  onRow: boolean;
  onTrackToggle:
    | ((id: string, control: "arm" | "highlight" | "mute" | "solo") => void)
    | undefined;
  openClip: ReturnType<typeof useClipDrag>["openClip"];
  openFrozenNotes: ReturnType<typeof useClipDrag>["openFrozenNotes"];
  pendingEdits: readonly PendingEdit[];
  picked: string[];
  ppb: number;
  proj: WebProject;
  readOnly: boolean;
  resize: ReturnType<typeof useClipDrag>["resize"];
  ri: number;
  rolling: boolean;
  row: { kind: "track"; track: WebTrack; index: number; grouped: boolean };
  rowDrag: { family: LaneFamily; lane: string; over: string | null } | null;
  rowH: number;
  rowNear: (ri: number, h: number) => boolean;
  sel: Selection | null;
  selBox: ReturnType<typeof useTimelineStatus>["selBox"];
  selRange: ReturnType<typeof useTimelineStatus>["selRange"];
  selSlice: (b: { beatLo: number; beatHi: number }) => JSX.Element;
  setCaret: Dispatch<SetStateAction<Caret>>;
  setFade: ReturnType<typeof useClipDrag>["setFade"];
  setOpenTimeline: Dispatch<SetStateAction<string | null>>;
  setResize: ReturnType<typeof useClipDrag>["setResize"];
  setSel: Dispatch<SetStateAction<Selection | null>>;
  shownTimeline: WebTimeline | null;
  silent: (t: WebTrack) => boolean;
  t: WebTrack;
  takeCountInBeats: number;
  takeStartBeat: number;
  ti: number;
  trackWarnings: Record<string, string[]> | undefined;
  twoLine: boolean;
  unitRef: ReturnType<typeof useClipDrag>["unitRef"];
  x: (beat: number) => number;
  xNear: (left: number, w: number) => boolean;
}

export function TrackRow(d: TrackRowDeps) {
  const {
    GUTTER,
    alt,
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
    eff,
    endClipDrag,
    envProject,
    expanded,
    fade,
    flash,
    focus,
    follow,
    gutterProps,
    iconAside,
    inSel,
    instances,
    isMobile,
    kinOfCaret,
    labelled,
    laneName,
    laneNodes,
    laneW,
    mark,
    midiTake,
    move,
    msa,
    msaLine,
    onClipDragMove,
    onContextMenu,
    onEmptyClick,
    onFadeMove,
    onNodeMenu,
    onProblems,
    onReorder,
    onResizeMove,
    onRow,
    onTrackToggle,
    openClip,
    openFrozenNotes,
    pendingEdits,
    picked,
    ppb,
    proj,
    readOnly,
    resize,
    ri,
    rolling,
    row,
    rowDrag,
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
    shownTimeline,
    silent,
    t,
    takeCountInBeats,
    takeStartBeat,
    ti,
    trackWarnings,
    twoLine,
    unitRef,
    x,
    xNear,
  } = d;
  return (
    <div
      key={t.id}
      data-sel-row={rowKey(row)}
      className={cn(
        "flex border-b border-(--k7-hairline-row)",
        GROW,
        // Dimmed == not audible: muted itself, muted by its group, or silenced because something else is soloed.
        silent(t) && "opacity-50",
        // …and the reorder drag's two marks: the lane in hand, and the slot it would take.
        rowDrag?.lane === laneOf(t.id) && "opacity-40",
        rowDrag?.over === laneOf(t.id) &&
          rowDrag.lane !== laneOf(t.id) &&
          DROP_ROW,
      )}
      style={{ height: rowH }}
      // Right-click the lane or gutter → the track's commands. A clip stops this so its own menu wins.
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.(
          {
            kind: "track",
            id: t.id,
            ...(picked.length > 1 && picked.includes(t.id) ? { picked } : {}),
          },
          e.clientX,
          e.clientY,
        );
      }}
    >
      <div
        style={{ width: GUTTER }}
        {...gutterProps(row)}
        className={cn(
          // No `relative`: GUTTER_STICKY positions it, and two position classes would fight in `cn`.
          "flex shrink-0 cursor-pointer select-none overflow-hidden border-r border-hairline",
          msaLine
            ? "flex-col justify-center gap-2 px-1"
            : twoLine
              ? "items-center gap-1.5 px-2"
              : "items-center gap-1 px-2",
          GUTTER_STICKY,
          onReorder && !t.generated && GRAB_ROW,
          // On the row: a faint tint. Label selected: the full caret mark.
          onRow && !labelled && "bg-primary/10",
          inSel && "bg-primary/20",
          (labelled || picked.includes(t.id)) && LABEL_SELECTED,
        )}
      >
        {/* Both live meters, subscribing for themselves — see LaneMeter. */}
        {/* None on a timeline's lane: the engine plays none, only the song lane it is placed on. */}
        {!shownTimeline && <LaneMeter index={ti} armed={armed} />}
        {/* On a desk the icon stands beside both lines, the name's and the M S A's, two lines tall. */}
        {iconAside && (
          <TrackIcon
            name={t.name}
            color={t.color || undefined}
            className={cn(
              "relative shrink-0 text-[28px]",
              !t.color && "opacity-70",
              row.grouped && "ml-3",
            )}
          />
        )}
        <div
          className={
            iconAside
              ? "flex min-w-0 flex-1 flex-col justify-center gap-px"
              : "contents"
          }
        >
          {/* The instrument the name's prefix asks for ("ge.lead" → a strat), in the track's colour; undeclared gets a question mark. */}
          <span
            // The row shows the label alone, so the full name — the track's id and filename — has to be reachable here.
            title={[
              t.name,
              trackIcon(t.name)?.label,
              armed && "record-armed; records on play",
            ]
              .filter(Boolean)
              .join(" — ")}
            className={cn(
              "relative flex min-w-0 items-center gap-1 truncate",
              twoLine ? "flex-none" : "flex-1",
              row.grouped && !iconAside && "pl-3",
              // Armed red, soloed yellow. A ternary, not two classes: both can be true, and armed is about to write to disk.
              armed ? "text-arm" : eff.solo && "text-solo",
            )}
          >
            {!iconAside && (
              <TrackIcon
                name={t.name}
                color={t.color || undefined}
                // A coloured icon is the track's identity and holds full strength; an uncoloured one is decoration and sits back.
                className={cn("shrink-0", !t.color && "opacity-70")}
              />
            )}
            {/* Which attribute set this lane plays, before the name; `shrink-0` means a narrow gutter eats the name, not this. */}
            {alt && onNodeMenu && !shownTimeline && (
              <LaneAlternative
                track={t.name}
                names={alt.alternatives}
                current={alt.alternative}
                onOpen={(at) =>
                  onNodeMenu(
                    {
                      // A lane IS a module node, so it is addressable as one (apps/k7-daw-wasm/song/docs/trackModules.md).
                      module: t.id,
                      alternatives: alt.alternatives,
                      alternative: alt.alternative,
                      frozen: laneNodes?.frozen?.[t.id],
                    },
                    at,
                  )
                }
              />
            )}
            {/* The label alone: the row's position and the icon already say what "3.ge." would repeat at the gutter's expense. */}
            <span className="truncate">{trackLabel(t.name)}</span>
            {trackWarnings?.[t.id] && (
              <LaneWarning
                sentences={trackWarnings[t.id]}
                onOpen={onProblems}
              />
            )}
            <LaneVstFreeze
              rendered={laneNodes?.autoFrozen?.[t.id]}
              waiting={laneNodes?.autoFreezeWaiting?.[t.id]}
            />
          </span>
          {/* [m]ute / [s]olo / [a]rm, the graph's track nodes' own controls; a collapsed phone row keeps the name, mute and solo staying in the lane menu. */}
          {onTrackToggle && !shownTimeline && (msaLine || !isMobile) && (
            <div
              className={cn(
                "relative flex items-center",
                msaLine
                  ? "w-full gap-0.5"
                  : twoLine
                    ? "shrink-0 gap-0.5"
                    : "shrink-0 gap-1",
              )}
            >
              {msa.map(([control, on]) => (
                <LaneToggle
                  key={control}
                  kind={control}
                  on={on}
                  title={controlLabel(control, t.name)}
                  ariaLabel={controlLabel(control, t.name)}
                  touch={msaLine}
                  onToggle={() => onTrackToggle(t.id, control)}
                />
              ))}
            </div>
          )}
        </div>
        {onTrackToggle && !shownTimeline && isMobile && !msaLine && (
          <LaneChip
            mute={msa[0][1]}
            solo={msa[1][1]}
            arm={msa[2][1]}
            title={m["tl.laneChip"]({ name: t.name })}
            onOpen={(cx, cy) =>
              onContextMenu?.({ kind: "track", id: t.id }, cx, cy)
            }
          />
        )}
      </div>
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
    </div>
  );
}
