// TrackRow.tsx — a sound lane's row: its header with mute, solo and arm, its clips with their edges and
// fades, the take growing on it and its rectangle. A plain component, not memoised: its gestures
// close over the pane's scale, which every drag frame rebuilds.

import type { PendingEdit } from "@studio/k7-wasm/edit";
import type { DragHandlers } from "@studio/ui/lib/pointer";
import { cn } from "@studio/ui/lib/utils";
import type { TrackToggleKind } from "@studio/ui/track-toggle";
import type { Dispatch, JSX, SetStateAction } from "react";
import type { Instances } from "../../clipInstances";
import type { HistoryMark } from "../../historyMarks";
import type { Eff } from "../../laneMix";
import { type LaneFamily, laneOf, type Row, rowKey } from "../../rows";
import type { useVerbs } from "../../state/shellStore";
import type {
  WebAutomationLane,
  WebClip,
  WebProject,
  WebTimeline,
  WebTrack,
} from "../../types";
import { GROW } from "./grow";
import type { laneDrop } from "./laneDrop";
import {
  type Caret,
  type Cell,
  DROP_ROW,
  type Move,
  type Selection,
} from "./shared";
import { TrackHeader } from "./TrackHeader";
import { TrackLane } from "./TrackLane";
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
      <TrackHeader
        {...{
          GUTTER,
          alt,
          armed,
          eff,
          gutterProps,
          iconAside,
          inSel,
          isMobile,
          labelled,
          laneNodes,
          msa,
          msaLine,
          onContextMenu,
          onNodeMenu,
          onProblems,
          onReorder,
          onRow,
          onTrackToggle,
          picked,
          row,
          shownTimeline,
          t,
          ti,
          trackWarnings,
          twoLine,
        }}
      />
      <TrackLane
        {...{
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
        }}
      />
    </div>
  );
}
