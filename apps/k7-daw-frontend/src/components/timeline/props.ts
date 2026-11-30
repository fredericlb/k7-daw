// props.ts — what the shell hands the arrangement and what its commands may ask of it back. Every
// callback is a gesture the pane may offer: one the host leaves out is a handle the pane does not
// draw. TimelineTab and the hooks split from it read these.

import type { Clipboard, MaybeClipboard } from "@studio/k7-wasm/clipboard";
import type { PendingEdit } from "@studio/k7-wasm/edit";
import type { Task } from "@studio/k7-wasm/types";
import type { PasteResult } from "../../gridCaret";
import type { ResourceDropEvent } from "../../hooks/useTimelineDrop";
import type { RowTarget } from "../../rows";
import type { EditFocus } from "../../shellEquality";
import type { DropUpload, TimelineDropEvent } from "../../timelineDrop";
import type { TimelineMode } from "../../timelineMode";
import type { Tool } from "../../timelineTools";
import type { WebAutomationLane, WebVideoTrack } from "../../types";
import type { VideoEdit } from "../../videoDrag";
import type { EditTarget } from "../ClipView";
import type { Caret } from "../timeline/shared";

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
  /** Put the caret on lane `track` at timecode `tc` and drop any rectangle, so `selection copy` and `selection paste` act there; false when the lane is not drawn. */
  placeCaret: (track: string, tc: string) => boolean;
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

export interface TimelineTabProps {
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
}
