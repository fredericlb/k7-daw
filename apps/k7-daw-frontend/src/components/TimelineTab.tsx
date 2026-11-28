// TimelineTab.tsx — a keyboard-driven arrangement: one lane per track, clips positioned by
// beat, a live playhead, and a caret moved with hjkl/arrows. Only CONTINUOUS interaction
// lives here (the caret, growing the `v` rectangle, dragging a clip); every discrete action
// is a key binding naming a command, run from the shell via this component's imperative
// handle. See docs/timeline.md.

import { arrayEq, useEngineState } from "@studio/engine-browser/store";
import { contentBeats as contentBeatsOf } from "@studio/k7-wasm/gestureTimeline";
import { beatsToDuration, parsePosition } from "@studio/k7-wasm/timecode";
import { cn } from "@studio/ui/lib/utils";
import type { TrackToggleKind } from "@studio/ui/track-toggle";
import { MARKER_COLOR, ROW_H } from "@studio/ui-timeline/lanes";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { laneNamer } from "../clipNames";
import { useLatest } from "../hooks/useLatest";
import { laneMixOf } from "../laneMix";
import { cursorOf } from "../modeIcons";
import { m } from "../paraglide/messages.js";
import { usePaneProjectDoc } from "../queries/projectDoc";
import { projectRows, rowKey } from "../rows";
import {
  useReloadKey,
  useShell,
  useShellStore,
  useVerbs,
} from "../state/shellStore";
import { type TimelineMode, timelineMode } from "../timelineMode";
import type { Tool } from "../timelineTools";
import { followRename, timelineView } from "../timelineView";
import type { WebProject } from "../types";
import { Grid, type RulerMode, rulerScale, rulerTicks } from "./Ruler";
import { AutomationRow } from "./timeline/AutomationRow";
import { GroupRow } from "./timeline/GroupRow";
import { GROW } from "./timeline/grow";
import { HoverLine } from "./timeline/HoverLine";
import { laneDrop } from "./timeline/laneDrop";
import { Playhead } from "./timeline/Playhead";
import type { TimelineHandle, TimelineTabProps } from "./timeline/props";
import {
  type Caret,
  EXPAND_EXTRA,
  LABEL,
  type Move,
  NATURAL,
  NO_PENDING,
  NO_TASKS,
  NO_VIDEO,
  type Selection,
  UNDER_NAMES,
  UNDER_NAMES_TALL,
} from "./timeline/shared";
import { TimelineRuler } from "./timeline/TimelineRuler";
import { TimelineSwitch } from "./timeline/TimelineSwitch";
import { TrackRow } from "./timeline/TrackRow";
import { useCaretMoves } from "./timeline/useCaretMoves";
import { useClipDrag } from "./timeline/useClipDrag";
import { useRowGestures } from "./timeline/useRowGestures";
import { useTimelineCaret } from "./timeline/useTimelineCaret";
import { useTimelineHandle } from "./timeline/useTimelineHandle";
import { useTimelineKeys } from "./timeline/useTimelineKeys";
import { useTimelineLoop } from "./timeline/useTimelineLoop";
import { useTimelineStatus } from "./timeline/useTimelineStatus";
import { useTimelineViewport } from "./timeline/useTimelineViewport";
import { VideoRow } from "./timeline/VideoRow";
import { UploadProgress } from "./UploadProgress";

export type { TimelineHandle };

// Memoised: App re-renders on every caret move and scroll, and this pane stays mounted while hidden (../../docs/shell.md).
export const TimelineTab = memo(TimelineTabView);

function TimelineTabView({
  active,
  rolling,
  takeStartBeat,
  takeCountInBeats,
  midiTake = null,
  tasks = NO_TASKS,
  videoTracks: songVideoTracks,
  videoRowOrder,
  timelineVideoTracks,
  fps,
  onVideoEdit,
  onEditTarget,
  onOpenClip,
  onEmptyClick,
  onCaret,
  onView,
  pendingEdits = NO_PENDING,
  feedMove,
  feedTimecode,
  feedEventsMove,
  onFocusRow,
  trackControls,
  onTrackToggle,
  laneNodes,
  trackWarnings,
  onProblems,
  onNodeMenu,
  videoArmed,
  videoRecording,
  onDropFiles,
  onDropResource,
  dropUpload,
  pictureLanes = false,
  lanesLocked = false,
  ref,
}: TimelineTabProps) {
  // What a hovered History row touched, lit here — read from the store so a hover re-renders no one else (historyMarks.ts).
  const mark = useShell((s) => s.historyMark);
  // The ONE live value the body itself needs; the rest is drawn by Playhead and LaneMeter, which subscribe for themselves (docs/timeline.md).
  const armedIds = useEngineState((s) => s.armed, arrayEq);
  const reloadKey = useReloadKey();
  // A locked workspace: what it takes away is the EDITING GESTURES and only those (docs/state.md).
  const readOnly = useShell((s) => s.frozen);
  const {
    setStatus,
    openContextMenu: onContextMenu,
    runCommand,
    seek: onSeek,
    setLoop: onSetLoop,
  } = useVerbs();
  // The host's gestures; one it does not offer is a handle this pane does not draw (state/paneCommands.ts).
  const cmds = useShell((s) => s.commands);
  const onMoveEvent = cmds.moveEvent;
  const onResizeEvent = cmds.resizeEvent;
  const onFadeEvent = cmds.fadeEvent;
  // No tool on a host that offers none: a second device draws the pointer alone.
  const onToolLine = cmds.toolLine;
  // The structural edits are absent on a frozen song, the picture's half too on a song with no frame.
  const onNewTrack = readOnly ? undefined : cmds.newTrack;
  const onNewVideoTrack =
    readOnly || !pictureLanes ? undefined : cmds.newVideoTrack;
  const onVideoArm = readOnly ? undefined : cmds.videoArm;
  const onVideoToggle = readOnly ? undefined : cmds.videoToggle;
  const onReorder = readOnly ? undefined : cmds.reorder;
  // The shared document at this reload key, re-asked on a backoff while the service is not answering (queries/projectDoc.ts).
  const { doc: songDoc, failure } = usePaneProjectDoc(reloadKey);
  // Which of the project's timelines the pane draws, null for the song: session state, never written (timelineView.ts).
  const [openTimeline, setOpenTimeline] = useState<string | null>(null);
  const { doc: proj, timeline: shownTimeline } = useMemo(
    () => timelineView(songDoc, openTimeline),
    [songDoc, openTimeline],
  );
  // The engine plays what the pane shows: the open timeline alone from its start, else the song (timeline play).
  const onTimelinePlay = cmds.timelinePlay;
  // The song is what a project opens on, so only a CHANGE of timeline is sent; a pane leaving one gives the song back.
  const sentTimeline = useRef<string | null>(null);
  useEffect(() => {
    if (readOnly || !onTimelinePlay) return;
    if (openTimeline === sentTimeline.current) return;
    sentTimeline.current = openTimeline;
    onTimelinePlay(openTimeline);
    if (openTimeline) onSeek?.(0);
  }, [openTimeline, onTimelinePlay, readOnly, onSeek]);
  const playRef = useRef(onTimelinePlay);
  playRef.current = onTimelinePlay;
  useEffect(
    () => () => {
      if (sentTimeline.current !== null) playRef.current?.(null);
    },
    [],
  );
  // A renamed timeline stays open under its new name; a removed one gives the pane back to Main.
  const timelineIds = useMemo(
    () => (songDoc?.timelines ?? []).map((t) => t.id),
    [songDoc],
  );
  const lastIds = useRef<string[]>([]);
  useEffect(() => {
    const before = lastIds.current;
    lastIds.current = timelineIds;
    setOpenTimeline((open) => followRename(open, before, timelineIds));
  }, [timelineIds]);
  // A timeline's own picture lanes, which draw on the song's of their name wherever it is placed.
  const videoTracks = shownTimeline
    ? (timelineVideoTracks?.[shownTimeline.id] ?? NO_VIDEO)
    : songVideoTracks;
  // In a timeline's view a new lane is that timeline's.
  const onNewLane =
    shownTimeline && !readOnly && cmds.newTimelineLane
      ? () => cmds.newTimelineLane?.(shownTimeline.id)
      : onNewTrack;
  const error = failure ? failure.message : null;
  const [caret, setCaret] = useState<Caret>({ row: "", beat: 0 });
  const [sel, setSel] = useState<Selection | null>(null);
  // Expanded: taller lanes showing each clip's content. A per-session view toggle, on by default, not a saved preference.
  const wantExpanded = useShell((s) => s.lanesExpanded);
  const setExpanded = useShell((s) => s.setLanesExpanded);
  const expanded = wantExpanded && !lanesLocked;
  // Whether each lane's automation rows are drawn under it — a view toggle like Expand, writing nothing.
  const showAutomation = useShell((s) => s.automationShown);
  const setShowAutomation = useShell((s) => s.setAutomationShown);
  // Which unit the RULER counts in: a song carrying picture is read in bars while you write it and in seconds while you cut it.
  const shellStore = useShellStore();
  const rulerSeconds = useShell((s) => s.rulerSeconds);
  const setRulerSeconds = useShell((s) => s.setRulerSeconds);
  const rulerMode: RulerMode = rulerSeconds ? "seconds" : "bars";
  // Set once the clock button is pressed: from then on the picture arriving no longer picks the unit.
  const rulerChosen = useRef(false);
  useEffect(() => {
    // A picture project opens in seconds, once, as a store write the bar then shows; a press of the clock ends it.
    if (fps && !rulerChosen.current) {
      rulerChosen.current = true;
      setRulerSeconds(true);
    }
  }, [fps, setRulerSeconds]);
  const toggleRuler = useCallback(() => {
    rulerChosen.current = true;
    setRulerSeconds(!shellStore.getState().rulerSeconds);
  }, [setRulerSeconds, shellStore]);
  const {
    hoverMarker,
    setHoverMarker,
    hoverTask,
    setHoverTask,
    zoom,
    setZoom,
    zoomRef,
    fitRef,
    flash,
    setFlash,
    flashTimer,
    loop,
    setLoop,
  } = useTimelineLoop({ proj });
  // The clip being moved. A ref shadows it so the key handler reads the live value without re-binding on each nudge.
  const [move, setMove] = useState<Move | null>(null);
  const moveRef = useLatest<Move | null>(move);
  /** Which mode the keyboard is in — DERIVED here beside the two states it reads, so nothing can come to disagree (timelineMode.ts). */
  const mode = timelineMode(move, sel);
  const modeRef = useLatest<TimelineMode>(mode);
  /** Where an OS file drag is hovering — the lane it would land on and the beat it would land at, drawn until it leaves. */
  const [dropAt, setDropAt] = useState<{ lane: string; beat: number } | null>(
    null,
  );
  /** …and the TOOL, which is CHOSEN rather than derived: what a press means. Session only, never written (timelineTools.ts). */
  const tool = useShell((s) => s.tool);
  const setTool = useShell((s) => s.setTool);
  const toolRef = useLatest<Tool>(tool);
  // The tool's icon as the pointer — undefined for the arrow, whose picture the system already draws (modeIcons.tsx).
  const toolCursor = tool === "pointer" ? undefined : cursorOf(tool);
  // Read by the pointer-drag callbacks, which are defined above both — a drop uses the same commit enter does.
  const projRef = useRef<WebProject | null>(null);
  projRef.current = proj;
  const commitMoveRef = useRef<() => void>(() => {});

  // A committed move stops being drawn once the project it wrote has come back — which is also the right answer when the command FAILED.

  // biome-ignore lint/correctness/useExhaustiveDependencies: `proj` IS the signal — a new doc arrived.
  useEffect(() => {
    setMove((m) => (m?.pending ? null : m));
  }, [proj]);

  const barBeats = Math.max(1, proj?.timeSigNumerator || 4);
  // The song's tracks, and the rows they draw as (groups with members nested under).
  const allTracks = useMemo(() => proj?.tracks ?? [], [proj]);
  const rows = useMemo(
    () =>
      proj
        ? projectRows(
            proj,
            allTracks,
            videoTracks,
            showAutomation && !shownTimeline
              ? laneNodes?.automation
              : undefined,
            // A timeline's own lanes have no order of the song's to follow.
            shownTimeline ? undefined : videoRowOrder,
          )
        : [],
    [
      proj,
      allTracks,
      videoTracks,
      videoRowOrder,
      laneNodes?.automation,
      showAutomation,
      shownTimeline,
    ],
  );
  const clipEnd = (c: { start: number; length: number }) =>
    c.start + (c.length > 0 ? c.length : NATURAL);
  // What a clip's ENVELOPE depends on in the project, as one identity: an object literal in a prop is what memo cannot see through.
  const envProject = useMemo(
    () => ({
      tempo: proj?.tempo ?? 120,
      timeSigNumerator: proj?.timeSigNumerator ?? 4,
      timeSigDenominator: proj?.timeSigDenominator ?? 4,
    }),
    [proj?.tempo, proj?.timeSigNumerator, proj?.timeSigDenominator],
  );
  // A take's or a new sequence's lane, read off its generated id for the block's label (clipNames.ts).
  const laneName = useMemo(() => laneNamer(proj?.tracks ?? []), [proj?.tracks]);
  // The song's extent in whole bars (min 4) — what the caret moves within. Pattern lanes deliberately don't extend it.
  const contentBeats = useMemo(
    () =>
      // A timeline's view reaches at least its fixed end, where every placement of it is cut.
      contentBeatsOf(
        (proj?.tracks ?? []).flatMap((t) => t.clips.map((c) => clipEnd(c))),
        shownTimeline?.length ?? 0,
        barBeats,
      ),
    [proj, barBeats, shownTimeline],
  );

  const {
    view,
    visRows,
    rowsRef,
    scrollRef,
    isMobile,
    zoomX,
    zoomAtX,
    paneW,
    GUTTER,
    layout,
    beatLo,
    beatHi,
    clipWin,
  } = useTimelineViewport({ contentBeats, proj, rows, setZoom, zoom });
  const {
    clampCaret,
    caretRow,
    clipUnderCaret,
    focus,
    instances,
    kinOfCaret,
    caretTrackId,
  } = useTimelineCaret({
    active,
    beatHi,
    beatLo,
    caret,
    onEditTarget,
    proj,
    sel,
    setCaret,
    visRows,
  });
  const { picked, picking, togglePicking, rowDrag, follow, gutterProps } =
    useRowGestures({
      active,
      caret,
      onFocusRow,
      onReorder,
      readOnly,
      rows,
      setCaret,
      setSel,
    });
  // How a lane READS: muted, its group muted, or soloed away — mirroring withGroupMix and the engine's solo rule (laneMix.ts).
  // Solo is mixer-wide, so the live pattern lanes count too: a soloed one silences the authored tracks.
  const { effOf, silent, pictureOff } = useMemo(
    () => laneMixOf(allTracks, proj?.groups ?? [], videoTracks),
    [allTracks, proj, videoTracks],
  );

  const { step, clampCell, selRef, moveHead, nudgeMove } = useCaretMoves({
    beatHi,
    beatLo,
    clampCaret,
    rowsRef,
    sel,
    setMove,
    setSel,
    visRows,
  });
  // The drags, in a hook of their own (timeline/useClipDrag.ts).
  const {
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
  } = useClipDrag({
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
  });
  useTimelineKeys({
    active,
    clampCaret,
    commitMove,
    mode,
    modeRef,
    moveHead,
    nudgeMove,
    selRef,
    setCaret,
    setMove,
    setSel,
    setStatus,
    step,
  });
  // What the shell's commands drive (timeline/useTimelineHandle.ts).
  useTimelineHandle({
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
  });
  // Leaving the tab drops the pickup, rather than stranding a move whose keys no longer reach it.
  useEffect(() => {
    if (!active) setMove(null);
  }, [active]);

  // The playhead does NOT touch the caret: two independent positions, and only you move the caret — see docs/timeline.md.

  const { selBox, selRange } = useTimelineStatus({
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
  });
  // Only with nothing to draw: a failed RE-read keeps the last song on screen while useDocument retries.
  if (error && !proj)
    return (
      <div role="alert" className="p-4 text-sm text-(--k7-error)">
        {m["tl.unavailable"]({ error })}
      </div>
    );
  if (!proj)
    return <div className="p-4 text-sm text-fg-2">{m["common.loading"]()}</div>;

  // Drawing extent: the view's beat range fills the pane exactly, so it never scrolls. See docs/timeline.md.
  const availW = Math.max(0, paneW - GUTTER);
  const { ppb, laneW, lastBeat, bps } = layout;
  // Where a beat sits. The ONE place the zoom offset is applied, so nothing positioned can drift out of step.
  ppbRef.current = ppb; // the drag reads this on pointerdown (see beginClipDrag)
  const x = (beat: number) => (beat - beatLo) * ppb;
  // The ruler's scale, from the SHARED chooser (Ruler.tsx), so this ruler and the clip editors' cannot pick different ladders.
  const { unit, secStep, barStride } = rulerScale(
    rulerMode,
    ppb,
    barBeats,
    bps,
    lastBeat,
    fps,
  );
  // The drawn ticks, for the gestures that SNAP to one — cached on what draws them: built whole, they are up to ~190 000 entries a render.
  const ticksKey = `${rulerMode}|${beatLo}|${lastBeat}|${unit}|${barBeats}|${bps}|${secStep}|${fps}`;
  if (ticksCache.current?.key !== ticksKey)
    ticksCache.current = {
      key: ticksKey,
      beats: rulerTicks(
        rulerMode,
        beatLo,
        lastBeat,
        unit,
        barBeats,
        bps,
        secStep,
        undefined,
        fps,
      ).map((t) => t.beat),
    };
  const bars = ticksCache.current.beats;
  ticksRef.current = bars;
  bpsRef.current = bps;
  /** …and the step a CLIP drag moves in, in beats: whatever the ruler is drawing, snapping the OFFSET rather than the resulting position. */
  unitRef.current = rulerMode === "seconds" ? secStep * bps : unit;
  // Both tick layers take the same seven, so the ruler and the grid cannot read different units.
  const tickProps = {
    mode: rulerMode,
    beatLo,
    lastBeat,
    unit,
    barBeats,
    bps,
    secStep,
    fps,
  };

  // Markers inside the visible range, drawn in the ruler; num/den turn a right-click beat into a timecode.
  const tsNum = proj.timeSigNumerator;
  const tsDen = proj.timeSigDenominator;
  const visMarkers = (proj.markers ?? []).filter(
    (mk) => mk.beat >= beatLo && mk.beat <= lastBeat,
  );
  // The tasks pinned somewhere in view; a timecode this song's grid cannot read is not drawn rather than drawn wrong.
  const visTasks = tasks.flatMap((t) => {
    if (!t.at) return [];
    try {
      const beat = parsePosition(t.at.timecode, tsNum, tsDen);
      return beat >= beatLo && beat <= lastBeat ? [{ ...t, beat }] : [];
    } catch {
      return [];
    }
  });

  const { dropMark, onDragOver, onDragLeave, onDrop } = laneDrop({
    bars,
    beatLo,
    bps,
    cmds,
    dropAt,
    onDropFiles,
    onDropResource,
    ppb,
    readOnly,
    setDropAt,
    setStatus,
    tsDen,
    tsNum,
    visRows,
    x,
  });
  // The rectangle's slice on one row: drawn per row so it clips with the lane and the row's dimming reads through.
  const selSlice = (b: { beatLo: number; beatHi: number }) => (
    <div
      className="pointer-events-none absolute top-0 h-full bg-primary/25 outline outline-1 -outline-offset-1 outline-primary"
      style={{ left: x(b.beatLo), width: (b.beatHi - b.beatLo + 1) * ppb }}
    />
  );

  // Lane height (taller when expanded, ROW_H for groups); the playhead spans the ruler plus every row, so sum them.
  const rowH = expanded ? ROW_H + EXPAND_EXTRA : ROW_H;
  // A phone's gutter puts M/S/A on a line under the name, which only a tall row has room for (docs/timeline.md).
  const msaLine = isMobile && expanded;
  // The name on one line and M/S/A on the next, everywhere but a collapsed phone row (docs/timeline.md).
  const twoLine = !isMobile || msaLine;
  // A desk's track header: the icon beside the two lines rather than on the first.
  const iconAside = twoLine && !msaLine;
  const contentH =
    ROW_H +
    visRows.reduce(
      // A group header and an automation row are short; a lane row is not.
      (h, r) =>
        h + (r.kind === "group" || r.kind === "automation" ? ROW_H : rowH),
      0,
    );
  // Each row's top under the ruler, the y the clip window is tested against; the ruler's own height sits inside the margin.
  const rowTops: number[] = [];
  visRows.reduce((y, r) => {
    rowTops.push(y);
    return y + (r.kind === "group" || r.kind === "automation" ? ROW_H : rowH);
  }, 0);
  const rowNear = (ri: number, h: number) =>
    rowTops[ri] + h >= clipWin.y0 && rowTops[ri] <= clipWin.y1;
  const xNear = (left: number, w: number) =>
    left + w >= clipWin.x0 && left <= clipWin.x1;

  return (
    // min-w-0: without it the fixed-width lane sets this flex child's min width and the fit-to-pane scale ratchets.
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* What the pane draws: the song, or one of its timelines (TimelineSwitch.tsx). */}
      {/* Only once there IS another timeline: until then the pane is Main's alone, and `timeline new` makes one. */}
      {!!songDoc?.timelines?.length && (
        <TimelineSwitch
          timelines={songDoc?.timelines ?? []}
          open={shownTimeline?.id ?? null}
          onOpen={setOpenTimeline}
          onNew={readOnly ? undefined : cmds.newTimeline}
          lengthOf={(t) => beatsToDuration(t.length, tsNum, tsDen)}
          onContext={(id, x, y) =>
            onContextMenu?.({ kind: "timeline", id }, x, y)
          }
          draggable={!readOnly && !!cmds.addEvent}
        />
      )}
      <div className="flex min-h-0 flex-1">
        {/* `isolate` — load-bearing: it keeps this pane's four z-indices private from the shell's (docs/timeline.md). */}
        <div
          ref={scrollRef}
          // The tool's own icon AS the cursor, forced past the clip's `cursor-grab` so the hand says what a press will do.
          style={toolCursor ? { cursor: toolCursor } : undefined}
          className={cn(
            // No scrollbars, drawn or reserved: the wheel, the trackpad and the minimap move it, and the lanes never refit for a gutter.
            "isolate min-h-0 flex-1 overflow-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            toolCursor && "[&_*]:!cursor-[inherit]",
          )}
          {...{ onDragOver, onDragLeave, onDrop }}
        >
          <div
            style={{ width: GUTTER + laneW }}
            // Room under the last lane: scrolled to the end, it stops above the floating row and an open dock (docs/shell.md).
            className={cn(
              "relative select-none font-mono text-xs",
              "pb-(--k7-lanes-bottom,calc(var(--k7-float-h)+24px))",
            )}
          >
            {/* The GRID: the ruler's own ticks continued down the lanes, dashed and FIRST in the wrapper so everything paints over it. */}
            <div
              className={cn("pointer-events-none absolute top-0", UNDER_NAMES)}
              style={{ left: GUTTER, width: laneW, height: contentH }}
            >
              <Grid
                {...tickProps}
                ppb={ppb}
                laneW={laneW}
                left0={0}
                scroller={scrollRef}
                top={ROW_H} // below the ruler, which draws its own solid tick
                height={contentH - ROW_H}
              />
            </div>
            <TimelineRuler
              {...{
                GUTTER,
                availW,
                barStride,
                bars,
                beatHi,
                beatLo,
                feedTimecodeRef,
                hoverTask,
                laneW,
                loop,
                onContextMenu,
                onNewLane,
                onNewVideoTrack,
                onSeek,
                onToolLine,
                picking,
                ppb,
                proj,
                scrollRef,
                selRef,
                setHoverMarker,
                setHoverTask,
                setSel,
                setTool,
                shownTimeline,
                tickProps,
                togglePicking,
                tool,
                tsDen,
                tsNum,
                view,
                visMarkers,
                visRows,
                visTasks,
                x,
                zoomAtX,
                zoomX,
              }}
            />
            {visRows.map((row, ri) => {
              // Is this the caret's row, with its LABEL selected? The gutter wears the caret's own marks, because it IS the caret.
              const onRow = rowKey(row) === caret.row;
              const labelled = onRow && caret.beat === LABEL;
              // Inside the `v` rectangle? The gutter marks it too, so a rectangle reads as covering whole lanes.
              const inSel =
                !!selBox && ri >= selBox.rowLo && ri <= selBox.rowHi;

              // A group holds no material: a grey band naming what is below it. Its label still takes the caret, for mute/solo.
              if (row.kind === "group")
                return (
                  <GroupRow
                    key={`group:${row.group.id}`}
                    {...{
                      GUTTER,
                      gutterProps,
                      inSel,
                      labelled,
                      laneW,
                      onContextMenu,
                      row,
                      selBox,
                      selSlice,
                    }}
                  />
                );

              /** A PICTURE lane: decimal seconds against a beat grid, exactly convertible here, so they can be dragged (docs/picture.md). */
              if (row.kind === "video") {
                const vt = row.track;
                const toBeats = (s: number) => s * bps;
                return (
                  <VideoRow
                    key={`video:${vt.id}`}
                    {...{
                      GUTTER,
                      beginVideoDrag,
                      bps,
                      cancelVideoDrag,
                      clipWin,
                      commitVideoDrag,
                      dropAt,
                      dropMark,
                      expanded,
                      gutterProps,
                      inSel,
                      isMobile,
                      labelled,
                      laneW,
                      msaLine,
                      onContextMenu,
                      onReorder,
                      onVideoArm,
                      onVideoDragMove,
                      onVideoEdit,
                      onVideoToggle,
                      pictureOff,
                      ppb,
                      ri,
                      row,
                      rowDrag,
                      rowH,
                      rowNear,
                      selBox,
                      selSlice,
                      setOpenTimeline,
                      shownTimeline,
                      toBeats,
                      twoLine,
                      vdrag,
                      videoArmed,
                      videoRecording,
                      vt,
                      x,
                      xNear,
                    }}
                  />
                );
              }

              /** An AUTOMATION row: one knob of the lane above against song time — only a `custom` curve has a shape, and its header addresses the TRACK. */
              if (row.kind === "automation") {
                const lane = row.lane;
                const pts = lane.points
                  .map((pt) => {
                    try {
                      return {
                        b: parsePosition(
                          pt.time,
                          proj?.timeSigNumerator ?? 4,
                          proj?.timeSigDenominator ?? 4,
                        ),
                        tc: pt.time,
                        v: Math.min(1, Math.max(0, pt.value)),
                      };
                    } catch {
                      return null; // an unreadable timecode is one point, not a broken row
                    }
                  })
                  .filter(
                    (pt): pt is { b: number; tc: string; v: number } => !!pt,
                  )
                  .sort((a, b) => a.b - b.b);
                return (
                  <AutomationRow
                    key={rowKey(row)}
                    {...{
                      GUTTER,
                      bars,
                      beatLo,
                      gutterProps,
                      lane,
                      onContextMenu,
                      ppb,
                      proj,
                      pts,
                      readOnly,
                      row,
                      runCommand,
                      x,
                    }}
                  />
                );
              }

              const { track: t, index: ti } = row;
              const eff = effOf(t);
              // Present only for a lane with a CHOICE of attribute sets — see LaneAlternative.
              const alt = laneNodes?.alternatives?.[t.id];
              // M/S/A states: the graph's live trackControls when available, else the doc's own values.
              const ctl = trackControls?.[t.id];
              // Armed by the engine (audio) or by the browser (MIDI), which only trackControls knows of.
              const armed = armedIds.includes(t.id) || ctl?.arm === 1;
              const msa: [TrackToggleKind, boolean][] = [
                ["mute", ctl ? ctl.mute === 1 : !!t.mute],
                ["solo", ctl ? ctl.solo === 1 : !!eff.solo],
                ["arm", armed],
              ];
              return (
                <TrackRow
                  key={t.id}
                  {...{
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
                  }}
                />
              );
            })}

            {/* The lines over every lane, clipped under the names as the lanes are. */}
            <div
              className={cn(
                "pointer-events-none absolute top-0 z-20",
                UNDER_NAMES_TALL,
              )}
              style={{ left: GUTTER, width: laneW, height: contentH }}
            >
              {/* marker lines spanning the ruler and every lane, non-interactive: the ruler handle above owns hover and right-click. */}
              {visMarkers.map((mk) => (
                <div
                  key={mk.tc}
                  className={cn(
                    "pointer-events-none absolute top-0 z-20",
                    GROW,
                  )}
                  style={{
                    left: x(mk.beat),
                    height: contentH,
                    width: 1,
                    background: MARKER_COLOR,
                    boxShadow:
                      hoverMarker === mk.name
                        ? `0 0 6px ${MARKER_COLOR}`
                        : "none",
                  }}
                />
              ))}
              {/* playhead — its own subscriber, so the transport moves one div and re-renders nothing else here (see Playhead). */}
              {/* …the song's, or the open timeline's while it is auditioned from its start (timelineView.ts). */}
              <Playhead
                tempo={proj.tempo}
                beatLo={beatLo}
                beatHi={lastBeat}
                ppb={ppb}
                left0={0}
                height={contentH}
              />
              {/* Where a Pencil held over the lanes would land, on the drawn grid (HoverLine). */}
              <HoverLine
                scroller={scrollRef}
                ticks={bars}
                beatLo={beatLo}
                ppb={ppb}
                height={contentH}
              />
            </div>
          </div>
        </div>
      </div>
      {/* The drop's own bar, at the foot of the pane: a dragged video is where this surface waits longest. */}
      <UploadProgress
        fileName={dropUpload?.fileName ?? null}
        loaded={dropUpload?.loaded ?? 0}
        total={dropUpload?.total ?? 0}
        done={dropUpload?.done ?? 0}
        count={dropUpload?.count ?? 0}
        active={!!dropUpload}
      />
    </div>
  );
}
