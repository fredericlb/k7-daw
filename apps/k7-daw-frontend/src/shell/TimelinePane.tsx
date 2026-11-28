// TimelinePane.tsx — the arrangement's pane, mounted only while the project declares a `timeline`
// surface. Its props are references the shell holds still: an inline closure or literal here
// re-renders a hidden pane on every caret move (paneProps.test.ts).

import type { PendingEdit } from "@studio/k7-wasm/edit";
import type { Task } from "@studio/k7-wasm/schema";
import { cn } from "@studio/ui/lib/utils";
import type { TrackControlValues } from "@studio/ui-chains/graph";
import type { RefObject } from "react";
import type { EditTarget } from "../components/ClipView";
import type { CommandPending } from "../components/CommandBar";
import { type TimelineHandle, TimelineTab } from "../components/TimelineTab";
import type { NodeMenuTarget } from "../contextMenu";
import type { PlacedWarnings } from "../engineWarnings";
import type { RecInfo } from "../hooks/useProjectDoc";
import type { ResourceDropEvent } from "../hooks/useTimelineDrop";
import { PaneBoundary } from "../PaneBoundary";
import { PaneVisible } from "../paneVisible";
import type { Pane } from "../routes";
import type { RowTarget } from "../rows";
import type { EditFocus } from "../shellEquality";
import type { DropUpload, TimelineDropEvent } from "../timelineDrop";
import type { TimelineMode } from "../timelineMode";
import type { Tool } from "../timelineTools";
import type {
  WebAltChoice,
  WebAutomationLane,
  WebVideoProject,
  WebVideoTrack,
} from "../types";
import type { VideoEdit } from "../videoDrag";

interface TimelinePaneDeps {
  activePane: Pane;
  applyVideoEdit: (trackId: string, edits: VideoEdit[]) => Promise<void>;
  barPending: CommandPending | null;
  focusRowInPanes: (target: RowTarget) => void;
  full: Pane;
  hasTimeline: boolean;
  hasViewport: boolean;
  laneNodes: {
    alternatives: Record<string, WebAltChoice> | undefined;
    frozen: Record<string, "at" | "inside"> | undefined;
    autoFrozen: Record<string, string> | undefined;
    autoFreezeWaiting: Record<string, string> | undefined;
    automation: Record<string, WebAutomationLane[]>;
  };
  locked: boolean;
  onDropOnTimeline: (d: TimelineDropEvent) => Promise<void>;
  onDropResource: (d: ResourceDropEvent) => Promise<void>;
  onTrackToggle: (
    id: string,
    control: "arm" | "highlight" | "mute" | "solo",
  ) => void;
  openNodeMenu: (n: NodeMenuTarget, at: { x: number; y: number }) => void;
  openProblems: () => void;
  paneError: (name: string, e: Error) => void;
  paneFns: {
    feeds: {
      timecode: (tc: string, live: boolean) => void | undefined;
      move: (
        trackId: string,
        fromTc: string,
        toTc: string,
        toTrackId: string | undefined,
        live: boolean,
      ) => void | undefined;
      eventsMove: (
        tracks: string,
        from: string,
        to: string,
      ) => void | undefined;
    };
    openClip: (t: EditTarget) => void;
    emptyClick: () => void;
    openLibraryModule: (moduleFile: string) => void;
    openAssembly: (file: string, folder: string) => void;
    openChain: (ref: string, node?: string | undefined) => void;
    midiTake: { lane: string; from: number } | null;
  };
  paneProps: (p: Pane) => { onPointerDown: () => void };
  pendingEdits: PendingEdit[];
  placed: PlacedWarnings;
  projectTasks: Task[];
  recInfo: RecInfo;
  recordEnabled: boolean;
  reloadKey: number;
  rolling: boolean;
  setCaretIfMoved: (
    next: {
      row: string;
      beat: number;
      trackId: string | null;
      tc: string | null;
      eventTc: string | null;
      selection: { tracks: string; from: string; to: string } | null;
    } | null,
  ) => void;
  setEditTargetIfOther: (next: EditFocus | null) => void;
  setTlViewIfOther: (next: {
    mode: TimelineMode;
    tool: Tool;
    selecting: boolean;
    zoomed: boolean;
    loop: boolean;
    expanded: boolean;
  }) => void;
  takeStart: number;
  timelineRef: RefObject<TimelineHandle | null>;
  timelineUpload: DropUpload | null;
  trackControls: Record<string, TrackControlValues>;
  videoArmed: string | null;
  videoDoc: WebVideoProject | null;
  videoRecording: boolean;
  videoTracks: WebVideoTrack[];
}

export function TimelinePane(d: TimelinePaneDeps) {
  const {
    activePane,
    applyVideoEdit,
    barPending,
    focusRowInPanes,
    full,
    hasTimeline,
    hasViewport,
    laneNodes,
    locked,
    onDropOnTimeline,
    onDropResource,
    onTrackToggle,
    openNodeMenu,
    openProblems,
    paneError,
    paneFns,
    paneProps,
    pendingEdits,
    placed,
    projectTasks,
    recInfo,
    recordEnabled,
    reloadKey,
    rolling,
    setCaretIfMoved,
    setEditTargetIfOther,
    setTlViewIfOther,
    takeStart,
    timelineRef,
    timelineUpload,
    trackControls,
    videoArmed,
    videoDoc,
    videoRecording,
    videoTracks,
  } = d;
  return (
    <>
      {/* The ARRANGEMENT, only when the project declares a `timeline` surface — absent means not mounted (docs/shell.md). */}
      {hasTimeline && (
        <div
          {...paneProps("timeline")}
          className={cn(
            "flex min-h-0 min-w-0",
            full === "timeline" ? "flex-1" : "hidden",
          )}
        >
          <PaneVisible.Provider value={full === "timeline"}>
            <PaneBoundary
              name="timeline"
              resetKey={reloadKey}
              onError={paneError}
            >
              <TimelineTab
                ref={timelineRef}
                // What one-shot commands are doing, on the lanes before the round trip (pendingEdits.ts).
                pendingEdits={pendingEdits}
                active={activePane === "timeline"}
                lanesLocked={false}
                // …so an armed lane draws the take as it is played, instead of showing nothing while you record.
                rolling={rolling}
                takeStartBeat={takeStart}
                // The pre-roll, in beats: the growing clip skips it — none for a take the engine's record did not start.
                takeCountInBeats={
                  recordEnabled ? recInfo.countIn * recInfo.beatsPerBar : 0
                }
                // The open project's tasks, flagged in the ruler where they carry a timecode (docs/tasks.md).
                tasks={projectTasks}
                // …and the MIDI take, drawn on its lane the same way, whichever record started it.
                midiTake={paneFns.midiTake}
                videoTracks={videoTracks}
                videoRowOrder={videoDoc?.rowOrder}
                timelineVideoTracks={videoDoc?.timelines}
                // A song with no picture lane has no frame to land on, whatever its document defaults.
                fps={videoTracks.length ? videoDoc?.fps : undefined}
                // The picture drag guards on this handler's own presence, so a locked shell simply has none.
                onVideoEdit={locked ? undefined : applyVideoEdit}
                // …and so does the file drop, for the same reason: a locked song has nowhere to put the bytes.
                onDropFiles={locked ? undefined : onDropOnTimeline}
                onDropResource={locked ? undefined : onDropResource}
                dropUpload={timelineUpload}
                // A song with a frame has two kinds of lane, which makes the new-lane button a menu.
                pictureLanes={hasViewport}
                onEditTarget={setEditTargetIfOther}
                onOpenClip={paneFns.openClip}
                onEmptyClick={paneFns.emptyClick}
                onCaret={setCaretIfMoved}
                onView={setTlViewIfOther}
                // While the bar is filling a command whose open field wants a timecode, the ruler ANSWERS it instead of committing.
                feedTimecode={
                  barPending?.kind === "timecode"
                    ? paneFns.feeds.timecode
                    : undefined
                }
                feedMove={
                  barPending?.canonical === "event move"
                    ? paneFns.feeds.move
                    : undefined
                }
                // …and the selection rectangle answers `events move` the same way, leaving only the delta to type.
                feedEventsMove={
                  barPending?.canonical === "events move"
                    ? paneFns.feeds.eventsMove
                    : undefined
                }
                onFocusRow={focusRowInPanes}
                // The picture lane armed for its camera, and whether one is rolling (hooks/useVideoRecording.ts).
                videoArmed={videoArmed}
                videoRecording={videoRecording}
                trackControls={trackControls}
                onTrackToggle={onTrackToggle}
                laneNodes={laneNodes}
                trackWarnings={placed.byTrack}
                onProblems={openProblems}
                // The lane's ⋮ menu, from the gutter badge — the SAME one the chains pane opens on a lane's node.
                onNodeMenu={openNodeMenu}
              />
            </PaneBoundary>
          </PaneVisible.Provider>
        </div>
      )}
    </>
  );
}
