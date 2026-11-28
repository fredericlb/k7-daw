// TimelineTab.tsx — a keyboard-driven arrangement: one lane per track, clips positioned by
// beat, a live playhead, and a caret moved with hjkl/arrows. Only CONTINUOUS interaction
// lives here (the caret, growing the `v` rectangle, dragging a clip); every discrete action
// is a key binding naming a command, run from the shell via this component's imperative
// handle. See docs/timeline.md.

import { arrayEq, useEngineState } from "@studio/engine-browser/store";
import type { Clipboard, MaybeClipboard } from "@studio/k7-wasm/clipboard";
import type { PendingEdit } from "@studio/k7-wasm/edit";
import {
  contentBeats as contentBeatsOf,
  timelineLayout,
} from "@studio/k7-wasm/gestureTimeline";
import {
  beatsToDuration,
  beatsToPosition,
  parsePosition,
} from "@studio/k7-wasm/timecode";
import type { Task } from "@studio/k7-wasm/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@studio/ui/dropdown-menu";
import { ListTodo, Music, Plus } from "@studio/ui/icons";
import { cn } from "@studio/ui/lib/utils";
import type { TrackToggleKind } from "@studio/ui/track-toggle";
import { usePointerFollow } from "@studio/ui-timeline/drag";
import { holdToArm } from "@studio/ui-timeline/hold";
import { MARKER_COLOR, mobileGutter, ROW_H } from "@studio/ui-timeline/lanes";
import { useElementWatch } from "@studio/ui-timeline/measure";
import {
  useHZoom,
  usePanScroll,
  zoomCeiling,
} from "@studio/ui-timeline/panZoom";
import { nearestTick } from "@studio/ui-timeline/ticks";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { caretKeyDelta } from "../caretKeys";
import { materialInstances, materialOf } from "../clipInstances";
import { laneNamer } from "../clipNames";
import type { PasteResult } from "../gridCaret";
import { useLatest } from "../hooks/useLatest";
import type { ResourceDropEvent } from "../hooks/useTimelineDrop";
import { isTyping } from "../hooks/useWindowKey";
import { laneMixOf } from "../laneMix";
import { togglePicked } from "../lanePick";
import { cursorOf } from "../modeIcons";
import { m } from "../paraglide/messages.js";
import { useEscapeLayer } from "../popins";
import { usePaneProjectDoc } from "../queries/projectDoc";
import {
  dropLaneOf,
  findRow,
  isCellRow,
  type LaneFamily,
  orderableLane,
  projectRows,
  type Row,
  type RowTarget,
  rowIndexOf,
  rowKey,
  rowTarget,
  stepRow,
} from "../rows";
import { ToolMenu } from "../shell/ToolMenu";
import type { EditFocus } from "../shellEquality";
import {
  useReloadKey,
  useShell,
  useShellStore,
  useVerbs,
} from "../state/shellStore";
import type { DropUpload, TimelineDropEvent } from "../timelineDrop";
import { moveNudge, type TimelineMode, timelineMode } from "../timelineMode";
import type { Tool } from "../timelineTools";
import { followRename, timelineView } from "../timelineView";
import { TrackIcon } from "../trackIcons";
import type { WebAutomationLane, WebProject, WebVideoTrack } from "../types";
import { useIsMobile } from "../useIsMobile";
import { DRAG_SLOP, type VideoEdit } from "../videoDrag";
import type { EditTarget } from "./ClipView";
import {
  Grid,
  type RulerMode,
  RulerTicks,
  rulerScale,
  rulerTicks,
} from "./Ruler";
import { AutomationRow } from "./timeline/AutomationRow";
import { GroupRow } from "./timeline/GroupRow";
import { GROW } from "./timeline/grow";
import { HoverLine } from "./timeline/HoverLine";
import { laneDrop } from "./timeline/laneDrop";
import { Playhead } from "./timeline/Playhead";
import {
  type Caret,
  type Cell,
  type ClipWindow,
  EXPAND_EXTRA,
  GUTTER_WIDE,
  LABEL,
  MIN_ZOOM_OUT,
  type Move,
  NATURAL,
  NEW_TRACK_BTN,
  NO_PENDING,
  NO_TASKS,
  NO_VIDEO,
  PX_PER_BEAT,
  type Selection,
  samePick,
  UNDER_NAMES,
  UNDER_NAMES_TALL,
  type Viewport,
  WHOLE,
} from "./timeline/shared";
import { TimelineSwitch } from "./timeline/TimelineSwitch";
import { TrackRow } from "./timeline/TrackRow";
import { useClipDrag } from "./timeline/useClipDrag";
import { useTimelineHandle } from "./timeline/useTimelineHandle";
import { useTimelineStatus } from "./timeline/useTimelineStatus";
import { VideoRow } from "./timeline/VideoRow";
import { UploadProgress } from "./UploadProgress";

// Fallback beat width, used only before the pane is measured — after that the view's range fills it exactly.
export interface TimelineHandle {
  toggleSelect: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomReset: () => void;
  /** `ui fit` — the view centred on one placement, its lane on screen and the clip flashed; again, back to the view before. */
  frameClip: (clip: {
    track?: string;
    id: string;
    start: number;
    length: number;
  }) => void;
  seekToCaret: () => void;
  /** `transport step` — the drawn tick after (`1`) or before (`-1`) `sec`, in seconds; null past either end (docs/timeline.md). */
  stepTarget: (sec: number, dir: 1 | -1) => number | null;
  toggleLoop: () => void;
  /** `selection copy` — the events the rectangle holds, in its own coordinates (clipboard.ts). */
  copy: () => MaybeClipboard;
  /** `selection paste` — the `events add` line putting the clipboard down at the caret. */
  pasteLine: (clip: Clipboard) => PasteResult;
  /** `selection delete` — the line removing what `copy` would take: the rectangle's events, or the one under the caret. */
  deleteLine: () => PasteResult;
  /** `selection split` — the cut the blade would make on the caret's lane, at `sec`, the PLAYHEAD; audio and picture alike. */
  splitLine: (sec: number) => PasteResult;
  /** `selection sequence` — an empty sequence over the rectangle's period on each of its lanes, as one `sequence empty`. */
  sequenceLine: () => PasteResult;
  startMove: () => void;
  // The header toggles, so `ui ruler`, `ui lanes` and `ui automation` reach what the buttons reach.
  toggleRuler: () => void;
  toggleLanes: () => void;
  toggleAutomation: () => void;
  /** `ui tool <name>` — which tool this surface is holding. Its own, since a cut means nothing on a graph. */
  setTool: (t: Tool) => void;
}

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
}: {
  active: boolean;
  /** A bottom panel is open: the lanes draw folded and Expand is dead, the user's choice kept for when it closes (docs/shell.md). */
  lanesLocked?: boolean;
  /** The project declares a frame, so the new-lane button offers a PICTURE lane too. */
  pictureLanes?: boolean;
  /** Is a take rolling, and from which beat — both PROPS and not subscriptions, since they change once per take. */
  rolling: boolean;
  takeStartBeat: number;
  /** The take's pre-roll in BEATS, so the growing clip can skip it: those bars record nothing. */
  takeCountInBeats: number;
  /** The open project's tasks from TODOS.md; those with a timecode are flagged in the ruler (docs/tasks.md). */
  tasks?: readonly Task[];
  /** The MIDI take being captured right now, and the beat it starts on — the browser's, so absent from the engine's armed set. */
  midiTake?: { lane: string; from: number } | null;
  // The song's picture lanes, from the SECOND compile of the same folder (the Worker's `videoDoc`) — see hooks/useVideoDoc.ts.
  videoTracks: WebVideoTrack[];
  /** …and where the rows put them among the sound lanes: `trackOrder` as stated (WebVideoProject.rowOrder). */
  videoRowOrder?: string[];
  /** …and each timeline's own, drawn in place of those while it is open (`WebVideoProject.timelines`). */
  timelineVideoTracks?: Record<string, WebVideoTrack[]>;
  /** The picture's frame rate, absent when the song has none — it puts the seconds ruler's fine ticks on frames (docs/picture.md). */
  fps?: number;
  /** A picture placement was dragged: set these fields of it in SECONDS, by `ref`, as a LIST — one gesture, one read-modify-write (docs/picture.md). */
  onVideoEdit?: (trackId: string, edits: VideoEdit[]) => void;
  /** OS files were dropped on a lane: upload, declare and place them. Absent ⇒ the pane refuses the drag (hooks/useTimelineDrop.ts). */
  onDropFiles?: (d: TimelineDropEvent) => void;
  /** A clip from the resources panel dropped on a lane of its kind (ResourcesPanel.tsx). */
  onDropResource?: (d: ResourceDropEvent) => void;
  /** …and how far that upload has got, drawn at the foot of the pane — the file tree's bar, over here. */
  dropUpload?: DropUpload | null;
  onEditTarget: (t: EditFocus | null) => void; // the clip under the caret, for the shell
  // A clip was CLICKED — a press that never moved; the caret-driven `onEditTarget` above is a different question.
  onOpenClip?: (t: EditTarget) => void;
  // The bare lane was clicked — the counterpart of `onOpenClip`: the shell puts the graph back.
  onEmptyClick?: () => void;
  /** The caret: its position, the track it is on, and the same two facts as TIMECODES — computed here, the only place that knows the beat grid. */
  onCaret: (
    c: Caret & {
      trackId: string | null;
      /** Where the caret is. Null when it is parked on a row's label rather than in time. */
      tc: string | null;
      /** Where the event under it STARTS — how every `event` verb addresses one. Null on bare lane. */
      eventTc: string | null;
      /** The RECTANGLE, when one is drawn: the lanes it covers comma-joined, and its span — reported unconditionally, since a command may be answered before its form exists. */
      selection: { tracks: string; from: string; to: string } | null;
    },
  ) => void;
  // What state the timeline is in, for the key conditions — and for `expanded`, which the SHELL acts on (docs/shell.md).
  onView: (v: {
    /** Which MODE the keyboard is in, derived from the two below rather than stored (timelineMode.ts). */
    mode: TimelineMode;
    /** …and which TOOL a press means, which is chosen rather than derived (timelineTools.ts). */
    tool: Tool;
    selecting: boolean;
    zoomed: boolean;
    loop: boolean;
    expanded: boolean;
  }) => void;
  /** The PICTURE lane armed to record its camera, and whether one is rolling — the browser's, not the engine's (hooks/useVideoRecording.ts). */
  videoArmed?: string | null;
  videoRecording?: boolean;
  /** What one-shot commands are doing and the document not yet: drawn as done already (pendingEdits.ts). */
  pendingEdits?: readonly PendingEdit[];
  // Present only while the command bar is filling `event move`: the drag then ANSWERS the bar instead of committing (docs/timeline.md).
  feedMove?: (
    trackId: string,
    fromTc: string,
    toTc: string,
    toTrackId: string | undefined,
    live: boolean,
  ) => void;
  // Present only while the bar's OPEN field is asking for a timecode: a click on the ruler answers it instead of seeking.
  feedTimecode?: (tc: string, live: boolean) => void;
  // Present only while the bar is filling `events move`: the rectangle then ANSWERS its region on every change.
  feedEventsMove?: (tracks: string, from: string, to: string) => void;
  // A header was DOUBLE-clicked: point the shell's other panes at this row — selecting it is this component's own business.
  onFocusRow?: (target: RowTarget) => void;
  // Per-track mute/solo/arm by track id — the same state the graph's track nodes draw, so the two stay in lockstep.
  trackControls?: Record<string, { mute: number; solo: number; arm: number }>;
  onTrackToggle?: (
    id: string,
    control: "mute" | "solo" | "arm" | "highlight",
  ) => void;
  /** The engine warnings that name a lane or one of its modules, as sentences by lane id: the gutter wears a warning icon. */
  trackWarnings?: Record<string, string[]>;
  /** The warning icon was clicked: open the problems list. */
  onProblems?: () => void;
  /** What the graph knows about each lane's NODE, by lane id — the same maps the chains pane draws from (apps/k7-daw-wasm/song/docs/alternatives.md). */
  laneNodes?: {
    alternatives?: Record<
      string,
      { alternatives: string[]; alternative: string }
    >;
    frozen?: Record<string, "at" | "inside">;
    /** A lane inside an automatic VST freeze, → the VST: the engine lacks it and plays the render (apps/k7-daw-wasm/song/docs/autoFreeze.md). */
    autoFrozen?: Record<string, string>;
    /** …the same, with no render made yet: the lane plays without the VST until one is. */
    autoFreezeWaiting?: Record<string, string>;
    /** Each lane's automation, by track id, from the graph — one row per entry, drawn under the lane. */
    automation?: Record<string, WebAutomationLane[]>;
  };
  /** Open a lane's ⋮ menu at a point — the shell's, being the same menu the chains graph opens on the same node. */
  onNodeMenu?: (
    n: {
      module?: string;
      alternatives?: string[];
      alternative?: string;
      frozen?: "at" | "inside";
    },
    at: { x: number; y: number },
  ) => void;
  ref?: React.Ref<TimelineHandle>;
}) {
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
  // The name of the marker the cursor is over, shown in the header while hovering.
  const [hoverMarker, setHoverMarker] = useState<string | null>(null);
  // The task flag the cursor is over: its text is drawn under the ruler, which clips its own children.
  const [hoverTask, setHoverTask] = useState<{
    beat: number;
    text: string;
  } | null>(null);
  // The zoom stack: [] is the song at rest, the last entry is what's drawn.
  const [zoom, setZoom] = useState<Viewport[]>([]);
  const zoomRef = useLatest(zoom);
  // The zoom level Fit pushed, so a second Fit pops that one level and nothing a person zoomed after it.
  const fitRef = useRef<{ depth: number } | null>(null);
  // The clip Fit just framed, outlined a moment so the eye finds it.
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The transport loop as an inclusive beat range, or null. The engine enforces the wrap; this only draws the band.
  const [loop, setLoop] = useState<{ lo: number; hi: number } | null>(null);
  // …and the loop the ENGINE holds, as one string so a frame that repeats it re-renders nothing.
  const engineLoop = useEngineState((s) =>
    s.loop?.on ? `${s.loop.start}|${s.loop.end}` : s.loop ? "off" : "",
  );
  // Adopted when it CHANGES, not each frame, so a frame older than a loop just set here cannot undo it.
  const lastEngineLoop = useRef("");
  useEffect(() => {
    // Not before the document: a refreshed page hears the engine first, and would mark its loop as adopted with nowhere to draw it.
    if (!proj || engineLoop === lastEngineLoop.current) return;
    lastEngineLoop.current = engineLoop;
    if (!engineLoop) return;
    if (engineLoop === "off") {
      setLoop(null);
      return;
    }
    const [start, end] = engineLoop.split("|").map(Number);
    const lo = (start * proj.tempo) / 60;
    // The band is inclusive of its last cell; the engine's end is where the loop wraps, one cell after it.
    const hi = (end * proj.tempo) / 60 - 1;
    setLoop((cur) =>
      cur && cur.lo === lo && cur.hi === hi ? cur : { lo, hi },
    );
  }, [engineLoop, proj]);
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

  // --- the zoom: which rows and which beats the view is narrowed to ----------------

  const view = zoom.length ? zoom[zoom.length - 1] : null;

  // A zoom whose rows are gone describes a view that no longer exists: pop it, a level at a time.
  useEffect(() => {
    if (!rows.length) return;
    setZoom((z) => {
      let out = z;
      while (
        out.length &&
        !(
          findRow(rows, out[out.length - 1].rowFrom) &&
          findRow(rows, out[out.length - 1].rowTo)
        )
      )
        out = out.slice(0, -1);
      return out.length === z.length ? z : out; // same array unless something popped
    });
  }, [rows]);

  // The rows on screen. Zoomed runs are contiguous, so a slice suffices. Everything downstream reads this.
  const visRows: Row[] = useMemo(() => {
    if (!view) return rows;
    const a = rowIndexOf(rows, view.rowFrom);
    const b = rowIndexOf(rows, view.rowTo);
    if (a < 0 || b < 0) return rows; // mid-pop (see above) — show everything for the frame
    return rows.slice(Math.min(a, b), Math.max(a, b) + 1);
  }, [rows, view]);

  // The caret walks every drawn row, but holds a BEAT only on rows that can carry a clip (see docs/timeline.md).
  const rowsRef = useLatest(visRows);

  // Measure the pane so the beat range fills it exactly. Keyed on `proj` — before it loads there is no pane to observe.
  const scrollRef = useRef<HTMLDivElement>(null);
  // Shadows the module constants below, so layout, zoom maths and playhead offset all follow one value.
  const isMobile = useIsMobile();
  // Wheel zooms past fit and middle-drag pans; the gutter is the fixed name column and does not scale. It reads the pane's width (a phone's column grows with it, lanes.ts), which useHZoom measures.
  // Below 1 the song is drawn past its end — only at rest, since a zoomed rectangle IS its range; see docs/timeline.md.
  const [zoomX, setZoomX, zoomAtX, paneW] = useHZoom(
    scrollRef,
    {
      gutter: (w) => (isMobile ? mobileGutter(w) : GUTTER_WIDE),
      min: view ? 1 : MIN_ZOOM_OUT,
    },
    [proj],
  );
  const GUTTER = isMobile ? mobileGutter(paneW) : GUTTER_WIDE;
  // Narrowing to a rectangle leaves the zoomed-out scale behind, or the wheel would wake up below fit.
  useEffect(() => {
    if (view) setZoomX((z) => Math.max(1, z));
  }, [view, setZoomX]);
  usePanScroll(scrollRef, [proj]);

  // The beat range on screen, and the only bounds the caret and selection know: the song (or more, zoomed out), or the zoomed rectangle.
  const layout = timelineLayout(
    view,
    contentBeats,
    zoomX,
    paneW,
    GUTTER,
    PX_PER_BEAT,
    proj?.tempo ?? 0,
  );
  const { beatLo, beatHi } = layout;

  // Keep the scroll offset across a pane switch — a display:none box has no layout to hold it. See docs/timeline.md.
  const savedScroll = useRef({ left: 0, top: 0 });
  // Once loaded, not per reload: the scroller exists only after the first document, and on mount there is none to hold.
  const loaded = !!proj;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `loaded` gates the scroller's existence.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const remember = () => {
      // What has panned under the name column, which every lane-space layer clips away (UNDER_NAMES).
      el.style.setProperty("--tl-clip", `${el.scrollLeft}px`);
      if (el.clientWidth)
        savedScroll.current = { left: el.scrollLeft, top: el.scrollTop };
    };
    el.addEventListener("scroll", remember, { passive: true });
    el.style.setProperty("--tl-clip", `${el.scrollLeft}px`);
    return () => el.removeEventListener("scroll", remember);
  }, [loaded]);
  // A pane shown again lays out at 0,0: put the offset it had back.
  useElementWatch(
    scrollRef,
    (el) => {
      const { left, top } = savedScroll.current;
      if (!el.clientWidth || (!left && !top)) return;
      if (el.scrollLeft === 0 && el.scrollTop === 0) {
        el.scrollLeft = left;
        el.scrollTop = top;
      }
    },
    {},
    [loaded],
  );

  // The viewport plus a screen each way, snapped to half-screens so a scroll re-renders only when it crosses one.
  const [clipWin, setClipWin] = useState<ClipWindow>(WHOLE);
  const readClipWin = useCallback(() => {
    const el = scrollRef.current;
    // A hidden pane measures 0: keep the window it had, it is what comes back.
    if (!el?.clientWidth || !el.clientHeight) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const sx = Math.floor(el.scrollLeft / (w / 2)) * (w / 2);
    const sy = Math.floor(el.scrollTop / (h / 2)) * (h / 2);
    const next = { x0: sx - w, x1: sx + 2 * w, y0: sy - h, y1: sy + 2 * h };
    setClipWin((cur) =>
      cur.x0 === next.x0 &&
      cur.x1 === next.x1 &&
      cur.y0 === next.y0 &&
      cur.y1 === next.y1
        ? cur
        : next,
    );
  }, []);
  useElementWatch(scrollRef, readClipWin, { scroll: true }, [proj]);
  // Before paint, after useHZoom's own layout effect has moved scrollLeft: a zoom must not draw one frame of missing clips.
  // biome-ignore lint/correctness/useExhaustiveDependencies: these are the triggers, the reading is off the DOM.
  useLayoutEffect(readClipWin, [zoomX, paneW, beatLo, beatHi, readClipWin]);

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

  // The lanes shift-clicked together, by track id — what the right-click offers to group (docs/timeline.md).
  const [picked, setPicked] = useState<string[]>([]);
  // Select mode, a finger's Shift: while it is on, a tap on a track's name picks the lane or drops it.
  const [picking, setPicking] = useState(false);
  const togglePicking = useCallback(() => {
    setPicking((on) => !on);
    setPicked([]);
  }, []);
  useEscapeLayer(active && picking, togglePicking);
  // Click a header: the row itself is selected, and a live rectangle is dropped, or a click would leave two selections drawn.
  const selectRow = useCallback((row: Row) => {
    setSel(null);
    setPicked([]);
    setCaret({ row: rowKey(row), beat: LABEL });
  }, []);
  // Shift-click a track's header: it joins the picked lanes, or leaves them; the lane named before it joins too, as the anchor.
  const pickRow = useCallback(
    (row: Row) => {
      if (row.kind !== "track") return selectRow(row);
      const id = row.track.id;
      const anchor =
        !picking && caret.row.startsWith("track:")
          ? caret.row.slice("track:".length)
          : null;
      setSel(null);
      setPicked((cur) => togglePicked(cur, id, anchor));
      setCaret({ row: rowKey(row), beat: LABEL });
    },
    [selectRow, caret.row, picking],
  );

  // Double-click a header: the shell points its other panes at the row. Nothing is written.
  const focusRow = useCallback(
    (row: Row) => {
      const target = rowTarget(row);
      if (target) onFocusRow?.(target);
    },
    [onFocusRow],
  );

  /** Dragging a header to a new slot: which lane is in hand, and which row's place it would take. */
  const [rowDrag, setRowDrag] = useState<{
    family: LaneFamily;
    lane: string;
    over: string | null;
  } | null>(null);
  // Read by the gutter's own onClick: a drag that moved must not also read as the click that selects the row.
  const rowMoved = useRef(false);
  // Every window-level drag here follows ONE pointer and abandons on a cancel — @studio/ui-timeline/drag.
  const follow = usePointerFollow();

  const beginRowDrag = useCallback(
    (e: React.PointerEvent, row: Row) => {
      if (e.button !== 0 || readOnly || !onReorder) return;
      // The gutter carries controls — mute, solo, arm, the ⋮ menu. A press on one of those is not a press on the handle.
      if ((e.target as HTMLElement).closest?.("button")) return;
      const from = orderableLane(row);
      if (!from) return;
      rowMoved.current = false;
      const y0 = e.clientY;
      const onMove = (ev: PointerEvent) => {
        if (!rowMoved.current && Math.abs(ev.clientY - y0) <= DRAG_SLOP) return;
        rowMoved.current = true;
        // The row under the pointer off the DOM, as every other drag here does — rows have three heights.
        const key = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest?.("[data-sel-row]")
          ?.getAttribute("data-sel-row");
        const over = dropLaneOf(rows, key, from.family);
        setRowDrag({ family: from.family, lane: from.lane, over });
      };
      const onUp = () => {
        setRowDrag((d) => {
          // A drop on nothing, or on the lane's own row, writes nothing: there is no move to journal.
          if (d?.over && d.over !== d.lane) onReorder(d.family, d.lane, d.over);
          return null;
        });
      };
      // A cancel drops the lane where it was: the next click elsewhere must not complete the move.
      const grab = () =>
        follow(e, { move: onMove, end: onUp, cancel: () => setRowDrag(null) });
      // A finger holds first, so a stray swipe on the gutter reorders nothing (@studio/ui-timeline/hold).
      holdToArm(e, { arm: grab }, e.currentTarget as HTMLElement);
    },
    [readOnly, onReorder, rows, follow],
  );

  // The gutter is the row's handle on all three kinds of row, paired with `select-none`: a double-click would else select the name.
  const gutterProps = useCallback(
    (row: Row) => ({
      onPointerDown: (e: React.PointerEvent) => beginRowDrag(e, row),
      // Swallowed after a drag: the same press cannot both move the lane and select it.
      onClick: (e: React.MouseEvent) => {
        if (rowMoved.current) return;
        if (e.shiftKey || picking) pickRow(row);
        else selectRow(row);
      },
      onDoubleClick: () => focusRow(row),
    }),
    [selectRow, pickRow, picking, focusRow, beginRowDrag],
  );

  // How a lane READS: muted, its group muted, or soloed away — mirroring withGroupMix and the engine's solo rule (laneMix.ts).
  // Solo is mixer-wide, so the live pattern lanes count too: a soloed one silences the authored tracks.
  const { effOf, silent, pictureOff } = useMemo(
    () => laneMixOf(allTracks, proj?.groups ?? [], videoTracks),
    [allTracks, proj, videoTracks],
  );

  // One row up/down: every row when a label is selected, only clip-holding lanes otherwise. Stays put at the ends.
  const step = useCallback(
    (c: Caret, delta: number): Caret =>
      clampCaret({
        ...c,
        row: stepRow(
          rowsRef.current,
          c.row,
          delta,
          c.beat === LABEL ? undefined : isCellRow,
        ),
      }),
    [clampCaret],
  );

  // The selection's head: unlike the caret it holds a real beat and walks EVERY row, groups and pattern lanes too.
  const clampCell = useCallback(
    (c: Cell): Cell => {
      const row = findRow(visRows, c.row) ?? visRows[0];
      if (!row) return c;
      return {
        row: rowKey(row),
        beat: Math.max(beatLo, Math.min(c.beat, beatHi)),
      };
    },
    [visRows, beatLo, beatHi],
  );

  // A ref so the key handler can branch on "is a selection live" without rebinding the listener on every head move.
  const selRef = useLatest<Selection | null>(sel);

  const moveHead = useCallback(
    (dBeat: number, dRow: number) =>
      setSel((s) =>
        s
          ? {
              ...s,
              // Reshaped by hand: a rectangle now, no longer the events that were picked.
              clips: undefined,
              head: clampCell({
                row: dRow
                  ? stepRow(rowsRef.current, s.head.row, dRow)
                  : s.head.row,
                beat: s.head.beat + dBeat,
              }),
            }
          : s,
      ),
    [clampCell],
  );

  // Nudge the pickup by `d` beats, kept inside what is drawn. `offset` is relative to origStart, so the ghost never moves.
  const nudgeMove = useCallback(
    (d: number) =>
      setMove((m) =>
        m
          ? {
              ...m,
              offset:
                Math.max(0, Math.min(m.origStart + m.offset + d, beatHi + 1)) -
                m.origStart,
            }
          : m,
      ),
    [beatHi],
  );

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
  // Escape backs out of a move in hand or a drawn selection — the ladder's innermost rungs, so the shell never also leaves the fullscreen pane.
  useEscapeLayer(active && mode !== "normal", () => {
    if (modeRef.current === "move") {
      setMove(null);
      setStatus(m["status.timeline.moveCancelled"]());
      return;
    }
    const s = selRef.current;
    setSel(null);
    if (s) setCaret(clampCaret(s.head)); // the caret lands where the selection ended
    setStatus(m["status.timeline.selectionCancelled"]());
  });

  // Caret movement and growing the selection, and only that — every discrete action is a command bound in keys.ts.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.key === "Escape") return;
      // One block per MODE, and the mode is derived from the state this used to read directly (timelineMode.ts).
      if (modeRef.current === "move") {
        // Move swallows keys HARD, the ones it answers and every other: a nudge must not also scroll the pane.
        const d = moveNudge(e.key);
        if (d) nudgeMove(d);
        else if (e.key === "Enter") commitMove();
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const selecting = modeRef.current === "select";
      // hjkl and the arrows walk in both remaining modes; WHAT they walk is the difference between them.
      const d = caretKeyDelta(e);
      if (!d) return;
      // Left off beat 1 selects the label; right returns to the lane, unless the row has none (clampCaret pins it).
      if (selecting) moveHead(d.dCol, d.dRow);
      else if (d.dCol)
        setCaret((c) =>
          clampCaret({
            ...c,
            beat: d.dCol < 0 ? Math.max(LABEL, c.beat - 1) : c.beat + 1,
          }),
        );
      // Up/down walk the rows: all of them with a label selected, only beat-holding lanes when in the lane.
      else setCaret((c) => step(c, d.dRow));
      e.preventDefault();
    };
    // Capture phase, so move mode's enter is intercepted before the shell's bubble-phase listener sees it.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, clampCaret, step, moveHead, nudgeMove, commitMove]);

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
            {/* ruler */}
            <div
              className="sticky top-0 z-40 flex bg-ground"
              style={{ height: ROW_H }}
            >
              {/* The corner: sticky BOTH ways, and needing no ground of its own since the ruler row is opaque across the full width. */}
              <div
                style={{ width: GUTTER }}
                className="sticky left-0 z-10 flex shrink-0 items-center border-r border-hairline bg-ground px-1"
              >
                {/* NEW TRACK, in the corner: the one place above the lanes that scrolls with neither axis, and `track new` like everything else. */}
                {/* One button, two shapes: a song with no frame has one kind of lane, so a menu of one would be a click for nothing. */}
                {/* The tool, left of "+ lane"; a host with no tool line (a second device) draws the pointer alone. */}
                {onToolLine && (
                  <ToolMenu
                    picking={picking}
                    onPicking={togglePicking}
                    tool={tool}
                    onTool={(t) => {
                      setTool(t);
                      if (t !== "pointer") setSel(null);
                    }}
                    className={`${NEW_TRACK_BTN} mr-1 px-2`}
                  />
                )}
                {onNewLane &&
                  (onNewVideoTrack && !shownTimeline ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          title={m["tl.newLane"]()}
                          className={NEW_TRACK_BTN}
                        >
                          <Plus className="h-3 w-3" />
                          {m["tl.lane"]()}
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        <DropdownMenuItem
                          className="gap-2 text-xs"
                          onSelect={onNewLane}
                        >
                          <Music className="h-3.5 w-3.5 opacity-70" />
                          {m["tl.audioLane"]()}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="gap-2 text-xs"
                          onSelect={onNewVideoTrack}
                        >
                          {/* The camcorder every picture lane wears, so the entry and the row it makes are one thing. */}
                          <TrackIcon
                            name=""
                            video
                            className="h-3.5 w-3.5 opacity-70"
                          />
                          {m["tl.videoLane"]()}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <button
                      type="button"
                      onClick={onNewLane}
                      title={
                        shownTimeline
                          ? m["tl.newTimelineLane"]()
                          : m["tl.newLaneOnly"]()
                      }
                      className={NEW_TRACK_BTN}
                    >
                      <Plus className="h-3 w-3" />
                      {m["tl.lane"]()}
                    </button>
                  ))}
              </div>
              {/* The ruler is both the transport scrubber and a time-range selector — click seeks, drag sweeps `v`'s rectangle (docs/timeline.md). */}
              <div
                className="relative cursor-pointer overflow-hidden font-mono"
                style={{ width: laneW }}
                onMouseDown={(e) => {
                  // A macOS Ctrl+click is the context menu's, not a seek: answered here, it cleared the selection the menu then looped.
                  if (e.button !== 0 || e.ctrlKey) return;
                  if (!visRows.length) return;
                  const el = e.currentTarget;
                  const rect = el.getBoundingClientRect();
                  const startX = e.clientX;
                  const startY = e.clientY;
                  const cellAt = (cx: number) =>
                    Math.max(
                      beatLo,
                      Math.min(
                        beatHi,
                        Math.floor(beatLo + (cx - rect.left) / ppb),
                      ),
                    );
                  const startBeat = cellAt(startX);
                  const firstRow = rowKey(visRows[0]);
                  const lastRow = rowKey(visRows[visRows.length - 1]);
                  // 0 = undecided, 1 = horizontal select, -1 = vertical zoom
                  let gesture: 0 | 1 | -1 = 0;
                  let dragged = false;
                  const zoomStart = zoomX;
                  const GESTURE_SLOP = 4; // px before committing to a gesture
                  const onMove = (ev: MouseEvent) => {
                    const dx = ev.clientX - startX;
                    const dy = ev.clientY - startY;
                    if (gesture === 0) {
                      if (
                        Math.abs(dx) < GESTURE_SLOP &&
                        Math.abs(dy) < GESTURE_SLOP
                      )
                        return;
                      gesture = Math.abs(dy) > Math.abs(dx) ? -1 : 1;
                      if (gesture === -1) el.style.cursor = "ns-resize";
                    }
                    if (gesture === -1) {
                      // Vertical drag → zoom, 1.005 per px; the ceiling is the pane's, not a constant of its own.
                      const next = Math.max(
                        view ? 1 : MIN_ZOOM_OUT,
                        Math.min(zoomCeiling(availW), zoomStart * 1.005 ** -dy),
                      );
                      // Anchor: keep the beat under the cursor fixed after the width change, through the package — see useHZoom's `zoomAt`.
                      zoomAtX(next, startX);
                    } else {
                      // Horizontal drag → selection
                      if (!dragged && Math.abs(dx) <= GESTURE_SLOP) return;
                      dragged = true;
                      const headBeat = cellAt(ev.clientX);
                      setSel((s) =>
                        s &&
                        s.anchor.row === firstRow &&
                        s.anchor.beat === startBeat &&
                        s.head.row === lastRow &&
                        s.head.beat === headBeat
                          ? s
                          : {
                              anchor: { row: firstRow, beat: startBeat },
                              head: { row: lastRow, beat: headBeat },
                            },
                      );
                    }
                  };
                  const onUp = () => {
                    window.removeEventListener("mousemove", onMove);
                    window.removeEventListener("mouseup", onUp);
                    el.style.cursor = "";
                    if (gesture === -1) return; // zoom gesture — nothing to undo
                    if (dragged) return; // selection stays
                    setSel(null); // plain click deselects and seeks
                    // Snapped to the nearest tick the ruler DREW: `bars` is that list, so the grid you see and the positions you can land on agree.
                    const raw = Math.max(
                      0,
                      beatLo + (startX - rect.left) / ppb,
                    );
                    const beat = nearestTick(bars, raw) ?? raw;
                    // If the bar is asking for a timecode, the click ANSWERS it and the transport stays put — only a click, never a drag.
                    if (feedTimecodeRef.current) {
                      feedTimecodeRef.current(
                        beatsToPosition(beat, tsNum, tsDen),
                        false,
                      );
                      return;
                    }
                    onSeek?.((beat * 60) / proj.tempo);
                  };
                  window.addEventListener("mousemove", onMove);
                  window.addEventListener("mouseup", onUp);
                  e.preventDefault();
                }}
                onContextMenu={(e) => {
                  // Right-click the ruler → 'add marker here', snapped to the same drawn tick a left-click seek uses (docs/timeline.md).
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const raw = Math.max(
                    0,
                    beatLo + (e.clientX - rect.left) / ppb,
                  );
                  const at = nearestTick(bars, raw) ?? raw;
                  onContextMenu?.(
                    {
                      kind: "marker-add",
                      tc: beatsToPosition(at, tsNum, tsDen),
                      // The same precedence `toggleLoop` applies: a selection is looped, otherwise a loop is cleared.
                      loop: selRef.current ? "set" : loop ? "clear" : undefined,
                    },
                    e.clientX,
                    e.clientY,
                  );
                }}
              >
                {/* The RULES always draw; only the NUMBERS thin out, strided on the bar's own index so scrolling never moves them (ticks.ts). */}
                <RulerTicks
                  {...tickProps}
                  ppb={ppb}
                  barStride={barStride}
                  scroller={scrollRef}
                />
                {/* The transport loop region over its bar range; the ENGINE does the wrapping, this only shows what is looping. */}
                {loop && (
                  <div
                    className="pointer-events-none absolute top-0 z-10 h-full border-x-2 border-warn bg-warn/20"
                    style={{
                      left: x(loop.lo),
                      width: (loop.hi + 1 - loop.lo) * ppb,
                    }}
                    title={m["tl.loopRegion"]()}
                  />
                )}
                {/* Marker handles: a diamond flag in the ruler, hover for the name and right-click to delete; the full line is drawn below. */}
                {visMarkers.map((mk) => (
                  <div
                    key={mk.tc}
                    className="absolute top-0 z-20 h-full -translate-x-1/2 cursor-pointer"
                    style={{ left: x(mk.beat), width: 12 }}
                    title={mk.name}
                    onMouseEnter={() => setHoverMarker(mk.name)}
                    onMouseLeave={() =>
                      setHoverMarker((n) => (n === mk.name ? null : n))
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation(); // don't also fire the ruler's "add marker"
                      onContextMenu?.(
                        { kind: "marker", name: mk.name },
                        e.clientX,
                        e.clientY,
                      );
                    }}
                  >
                    <div
                      className="absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rotate-45"
                      style={{ background: MARKER_COLOR }}
                    />
                  </div>
                ))}
                {/* Task flags at the ruler's foot: hover for the text; a click falls through to the ruler, which seeks there. */}
                {visTasks.map((t) => (
                  <button
                    type="button"
                    key={`task:${t.line}`}
                    className={cn(
                      "absolute bottom-0 z-20 -translate-x-1/2 border-0 bg-transparent p-0",
                      t.done ? "text-faint" : "text-warn",
                    )}
                    style={{ left: x(t.beat) }}
                    aria-label={t.text}
                    onMouseEnter={() =>
                      setHoverTask({ beat: t.beat, text: t.text })
                    }
                    onMouseLeave={() => setHoverTask(null)}
                    onFocus={() => setHoverTask({ beat: t.beat, text: t.text })}
                    onBlur={() => setHoverTask(null)}
                  >
                    <ListTodo className="h-3 w-3" />
                  </button>
                ))}
              </div>
              {/* The hovered task's text, hung under the ruler: inside it, the ruler's own clipping would cut it off. */}
              {hoverTask && (
                <div
                  className="pointer-events-none absolute z-50 max-w-xs rounded border border-hairline bg-menu px-2 py-1 text-xs text-fg-1 shadow"
                  style={{ top: ROW_H, left: GUTTER + x(hoverTask.beat) }}
                >
                  {hoverTask.text}
                </div>
              )}
            </div>

            {/* lanes — group headers with their members nested under them. */}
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
