// Panes.tsx — the panes, one on screen at a time: the editor (a popin when a command asks for a
// file), the arrangement, the desk and the graph. Each is mounted once and never unmounted,
// only hidden, so nothing it holds is lost (docs/shell.md).

import type { PendingEdit } from "@studio/k7-wasm/edit";
import { X } from "@studio/ui/icons";
import { cn } from "@studio/ui/lib/utils";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { DECK_ICONS, STUDIO_ICONS } from "../chainsIcons";
import { ChainsTab } from "../components/ChainsTab";
import type { EditTarget } from "../components/ClipView";
import type { CommandPending } from "../components/CommandBar";
import { type EditorHandle, EditorTab } from "../components/EditorTab";
import type { MinimapItem } from "../components/Minimap";
import { RackBuilder } from "../components/RackBuilder";
import { SurfaceTab } from "../components/SurfaceTab";
import { type TimelineHandle, TimelineTab } from "../components/TimelineTab";
import type { PlacedWarnings } from "../engineWarnings";
import type { useEngineLink } from "../hooks/useEngineLink";
import type { useInputDevices } from "../hooks/useInputDevices";
import type { SetStatus } from "../hooks/useLogs";
import type { MidiControlApi } from "../hooks/useMidiControl";
import type { useProjectDoc } from "../hooks/useProjectDoc";
import type { useTimelineDrop } from "../hooks/useTimelineDrop";
import type { useTrackControls } from "../hooks/useTrackControls";
import type { useVideoRecording } from "../hooks/useVideoRecording";
import { PaneBoundary } from "../PaneBoundary";
import { PaneVisible } from "../paneVisible";
import { m } from "../paraglide/messages.js";
import type { RowKey } from "../rows";
import type { EditFocus } from "../shellEquality";
import type { Setter } from "../state/overlaySlice";
import type { TimelineMode } from "../timelineMode";
import type { Tool } from "../timelineTools";
import type { RankedEngine, WebAltChoice, WebAutomationLane } from "../types";
import type { useBuilderElements } from "./useBuilderElements";
import type { useCardProps } from "./useCardProps";
import type { useCommandRunner } from "./useCommandRunner";
import type { useGraphActions } from "./useGraphActions";
import type { useMidiAndTakes } from "./useMidiAndTakes";
import type { useProjectReads } from "./useProjectReads";
import type { useProjectSession } from "./useProjectSession";
import type { useProjectSurfaces } from "./useProjectSurfaces";
import type { useRowFocus } from "./useRowFocus";
import type { useShellMenus } from "./useShellMenus";
import type { useShellPanes } from "./useShellPanes";

interface PanesDeps {
  activePane: ReturnType<typeof useShellPanes>["activePane"];
  applyVideoEdit: ReturnType<typeof useProjectSurfaces>["applyVideoEdit"];
  backToArrangement: ReturnType<typeof useShellPanes>["backToArrangement"];
  barPending: CommandPending | null;
  bumpReload: () => void;
  chainsBuilderEl: ReturnType<typeof useBuilderElements>["chainsBuilderEl"];
  chainsMidiRef: RefObject<MidiControlApi | null>;
  chainsOffScreen: ReturnType<typeof useShellPanes>["chainsOffScreen"];
  connected: ReturnType<typeof useEngineLink>["connected"];
  diagnostics: ReturnType<typeof useProjectSession>["diagnostics"];
  editorPopin: boolean;
  editorRef: RefObject<EditorHandle | null>;
  engine: RankedEngine | undefined;
  focusRowInPanes: ReturnType<typeof useRowFocus>["focusRowInPanes"];
  full: ReturnType<typeof useShellPanes>["full"];
  graphFocus: ReturnType<typeof useRowFocus>["graphFocus"];
  graphHostProps: ReturnType<typeof useCardProps>["graphHostProps"];
  hasTimeline: ReturnType<typeof useProjectSurfaces>["hasTimeline"];
  hasTurntables: ReturnType<typeof useProjectSurfaces>["hasTurntables"];
  hasViewport: ReturnType<typeof useProjectSurfaces>["hasViewport"];
  imp: ReturnType<typeof useProjectSession>["imp"];
  inputDevices: ReturnType<typeof useInputDevices>["devices"];
  insertIntoChain: ReturnType<typeof useGraphActions>["insertIntoChain"];
  insertingAt: ReturnType<typeof useCommandRunner>["insertingAt"];
  laneNodes: {
    alternatives: Record<string, WebAltChoice> | undefined;
    frozen: Record<string, "at" | "inside"> | undefined;
    autoFrozen: Record<string, string> | undefined;
    autoFreezeWaiting: Record<string, string> | undefined;
    automation: Record<string, WebAutomationLane[]>;
  };
  liveCardProps: ReturnType<typeof useCardProps>["liveCardProps"];
  locked: boolean;
  moduleBuilderEl: ReturnType<typeof useBuilderElements>["moduleBuilderEl"];
  onDropOnTimeline: ReturnType<typeof useTimelineDrop>["onDrop"];
  onDropResource: ReturnType<typeof useTimelineDrop>["onDropResource"];
  onTrackToggle: ReturnType<typeof useTrackControls>["onTrackToggle"];
  openModuleBuilder: ReturnType<typeof useShellPanes>["openModuleBuilder"];
  openNodeMenu: ReturnType<typeof useShellMenus>["openNodeMenu"];
  openProblems: () => void;
  openProject: ReturnType<typeof useProjectSession>["openProject"];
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
    openChain: (ref: string, node?: string) => void;
    midiTake: { lane: string; from: number } | null;
  };
  paneProps: ReturnType<typeof useShellPanes>["paneProps"];
  pendingEdits: PendingEdit[];
  placeInGraph: ReturnType<typeof useGraphActions>["placeInGraph"];
  placed: PlacedWarnings;
  project: ReturnType<typeof useProjectReads>["project"];
  projectDoc: ReturnType<typeof useProjectDoc>["doc"];
  projectTasks: ReturnType<typeof useMidiAndTakes>["projectTasks"];
  rackBuilder: boolean;
  recInfo: ReturnType<typeof useProjectDoc>["recInfo"];
  recordEnabled: boolean;
  regroupInputs: ReturnType<typeof useInputDevices>["regroup"];
  reloadKey: number;
  reportFramed: ReturnType<typeof useRowFocus>["reportFramed"];
  rev: string | null;
  rolling: boolean;
  setCaretIfMoved: (
    next: {
      row: RowKey;
      beat: number;
      trackId: string | null;
      tc: string | null;
      eventTc: string | null;
      selection: { tracks: string; from: string; to: string } | null;
    } | null,
  ) => void;
  setEditTargetIfOther: (next: EditFocus | null) => void;
  setEditorPopin: Dispatch<SetStateAction<boolean>>;
  setLaneNodes: Dispatch<
    SetStateAction<{
      alternatives: Record<string, WebAltChoice> | undefined;
      frozen: Record<string, "at" | "inside"> | undefined;
      autoFrozen: Record<string, string> | undefined;
      autoFreezeWaiting: Record<string, string> | undefined;
      automation: Record<string, WebAutomationLane[]>;
    }>
  >;
  setOpenItemIfOther: (next: MinimapItem | null) => void;
  setRackBuilder: Setter<boolean>;
  setStatus: SetStatus;
  setTlViewIfOther: (next: {
    mode: TimelineMode;
    tool: Tool;
    selecting: boolean;
    zoomed: boolean;
    loop: boolean;
    expanded: boolean;
  }) => void;
  stripH: ReturnType<typeof useShellPanes>["stripH"];
  takeStart: number;
  timelineRef: RefObject<TimelineHandle | null>;
  timelineUpload: ReturnType<typeof useTimelineDrop>["upload"];
  trackControls: ReturnType<typeof useTrackControls>["trackControls"];
  trackOrder: ReturnType<typeof useProjectDoc>["trackOrder"];
  turntableDeck: ReturnType<typeof useProjectSurfaces>["turntableDeck"];
  turntablesSurface: ReturnType<typeof useProjectSurfaces>["turntablesSurface"];
  videoArmed: string | null;
  videoDoc: ReturnType<typeof useProjectSurfaces>["videoDoc"];
  videoError: ReturnType<typeof useProjectSurfaces>["videoError"];
  videoRecording: ReturnType<typeof useVideoRecording>["recording"];
  videoSources: ReturnType<typeof useProjectSurfaces>["videoSources"];
  videoTracks: ReturnType<typeof useProjectSurfaces>["videoTracks"];
  vimMode: boolean;
  ws: ReturnType<typeof useProjectReads>["ws"];
}

export function Panes(d: PanesDeps) {
  const {
    activePane,
    applyVideoEdit,
    backToArrangement,
    barPending,
    bumpReload,
    chainsBuilderEl,
    chainsMidiRef,
    chainsOffScreen,
    connected,
    diagnostics,
    editorPopin,
    editorRef,
    engine,
    focusRowInPanes,
    full,
    graphFocus,
    graphHostProps,
    hasTimeline,
    hasTurntables,
    hasViewport,
    imp,
    inputDevices,
    insertIntoChain,
    insertingAt,
    laneNodes,
    liveCardProps,
    locked,
    moduleBuilderEl,
    onDropOnTimeline,
    onDropResource,
    onTrackToggle,
    openModuleBuilder,
    openNodeMenu,
    openProblems,
    openProject,
    paneError,
    paneFns,
    paneProps,
    pendingEdits,
    placeInGraph,
    placed,
    project,
    projectDoc,
    projectTasks,
    rackBuilder,
    recInfo,
    recordEnabled,
    regroupInputs,
    reloadKey,
    reportFramed,
    rev,
    rolling,
    setCaretIfMoved,
    setEditTargetIfOther,
    setEditorPopin,
    setLaneNodes,
    setOpenItemIfOther,
    setRackBuilder,
    setStatus,
    setTlViewIfOther,
    stripH,
    takeStart,
    timelineRef,
    timelineUpload,
    trackControls,
    trackOrder,
    turntableDeck,
    turntablesSurface,
    videoArmed,
    videoDoc,
    videoError,
    videoRecording,
    videoSources,
    videoTracks,
    vimMode,
    ws,
  } = d;
  return (
    <>
      {/* The panes reach the foot, the floating row over them; panels push nothing. */}
      <div
        className={`${editorPopin || rackBuilder ? "z-(--k7-z-menu)" : "z-(--k7-z-pane)"} flex min-h-0 flex-1 flex-col`}
      >
        <div className="flex min-h-0 flex-1">
          {/* The popin's backdrop: a click outside is the reliable way out, Escape belonging to the editor's vim. */}
          {editorPopin && (
            <div
              className="scrim fixed inset-0 z-(--k7-z-bar)"
              onPointerDown={() => setEditorPopin(false)}
            />
          )}
          {/* The rack builder popin: a 4×4 pad grid ending in modules/instruments/<name>, opened by `module create rack`. */}
          {rackBuilder && (
            <RackBuilder
              activeProject={ws?.activeProject ?? null}
              onClose={() => setRackBuilder(false)}
              onCreated={(ref) => {
                setRackBuilder(false);
                setStatus(m["rack.created"]({ ref }));
                bumpReload();
              }}
            />
          )}
          <div
            {...paneProps("editor")}
            className={cn(
              // `isolate` — load-bearing: CodeMirror's panels and gutters (z 200–300) would cover the floating command bar (docs/commandBar.md).
              "isolate flex min-h-0 min-w-0 flex-col",
              // The SAME element in the same place in the tree, restyled — so the open file, its undo history and the CodeMirror node survive.
              editorPopin
                ? "fixed inset-4 z-50 overflow-hidden rounded-lg border border-hairline bg-ground shadow-2xl sm:inset-x-[12%] sm:inset-y-[8%]"
                : full === "editor"
                  ? "flex-1"
                  : "hidden",
            )}
            // Stop above the floating minimap rather than over it — inline, because it is a measurement (see `stripH`).
            style={editorPopin && stripH ? { bottom: stripH + 8 } : undefined}
          >
            {editorPopin && (
              <button
                type="button"
                className="absolute right-2 top-2 z-10 rounded p-1 text-fg-2 hover:bg-row hover:text-fg-1"
                title={m["common.close"]()}
                onClick={() => setEditorPopin(false)}
              >
                <X className="h-4 w-4" />
              </button>
            )}
            {/* Per-frame work under a pane stops while CSS hides it, the pane staying mounted (paneVisible.ts). */}
            <PaneVisible.Provider value={editorPopin || full === "editor"}>
              <PaneBoundary
                name="editor"
                resetKey={reloadKey}
                onError={paneError}
              >
                <EditorTab
                  ref={editorRef}
                  active={activePane === "editor"}
                  // Only when it owns the screen, and not in the popin: that is one file, opened by a command that already named it.
                  showTree={full === "editor"}
                  popin={editorPopin}
                  activeProject={ws?.activeProject ?? null}
                  projectName={project?.name ?? null}
                  // A supervisor older than the field reports none: it runs level 1.
                  engineLevel={
                    engine ? (engine.engine.libraryLevel ?? 1) : undefined
                  }
                  vimMode={vimMode}
                  onOpenProject={openProject}
                  onImportProject={imp.askImport}
                  onEditTarget={setEditTargetIfOther}
                  onOpenItem={setOpenItemIfOther}
                  onOpenBuilder={openModuleBuilder}
                  onBack={hasTimeline ? backToArrangement : undefined}
                  onOpenLibraryModule={paneFns.openLibraryModule}
                  // The module builder takes the editor's place BESIDE the file tree, as the chains builder does (docs/moduleBuilder.md).
                  moduleBuilder={moduleBuilderEl}
                  // A chain row opens the builder ON that chain, both coming out of the one library repository.
                  chainsBuilder={chainsBuilderEl}
                  onOpenAssembly={paneFns.openAssembly}
                  onOpenChain={paneFns.openChain}
                  diagnostics={diagnostics}
                  videoSources={videoSources}
                  // The channel strip an `io: in` file gets under its text — what actually opens when somebody clicks an IN node.
                  inputDevices={inputDevices}
                  onRegroupInputs={connected ? regroupInputs : undefined}
                />
              </PaneBoundary>
            </PaneVisible.Provider>
          </div>

          <div
            className={cn(
              "flex min-h-0 min-w-0 flex-1",
              full === "editor" && "hidden",
            )}
          >
            {/* The pages, one of them on screen at a time; the frame floats over them (FloatingWindow below). */}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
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
                          recordEnabled
                            ? recInfo.countIn * recInfo.beatsPerBar
                            : 0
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
              {/* The DESK: a page mounted for as long as the project declares it, its document outliving its screen (docs/shell.md). */}
              {turntablesSurface && (
                <div
                  {...paneProps("turntables")}
                  className={cn(
                    "flex min-h-0 min-w-0",
                    full === "turntables" ? "flex-1" : "hidden",
                  )}
                >
                  <PaneBoundary
                    name="surface"
                    resetKey={reloadKey}
                    onError={paneError}
                  >
                    <SurfaceTab
                      surface={turntablesSurface}
                      deck={turntableDeck}
                      project={ws?.activeProject ?? "."}
                      rev={rev}
                      videoDoc={videoDoc}
                      videoError={videoError}
                      trackIds={trackOrder}
                      readOnly={locked}
                      videoArmed={videoArmed}
                    />
                  </PaneBoundary>
                </div>
              )}
              <div
                {...paneProps("chains")}
                className={cn(
                  "flex min-h-0 min-w-0",
                  chainsOffScreen ? "hidden" : "flex-1",
                )}
              >
                {/* The graph alone: what used to take its place is the bottom panel's `event` now (docs/shell.md). */}
                <div className="flex min-h-0 min-w-0 flex-1">
                  <PaneBoundary
                    name="chains"
                    resetKey={reloadKey}
                    onError={paneError}
                  >
                    <ChainsTab
                      {...graphHostProps}
                      {...liveCardProps}
                      active={!chainsOffScreen}
                      // A SET's lanes are DECKS and wear the record the header wears; the choice is the project's — see chainsIcons.tsx.
                      icons={hasTurntables ? DECK_ICONS : STUDIO_ICONS}
                      // The sidebar is fullscreen chrome, and the graph is only ever on screen as a whole page.
                      showList
                      onEdgeInsert={locked ? undefined : insertIntoChain}
                      onCanvasInsert={locked ? undefined : placeInGraph}
                      pendingInsert={insertingAt}
                      // The NOTES: whether the graph draws them, and how many — the count travels up because the button is in the footer.
                      onLaneNodes={setLaneNodes}
                      focus={graphFocus}
                      onFocused={reportFramed}
                      // …and the song's output level, for the fader on the OUT card — the same param the header's fader writes.
                      masterVolume={projectDoc?.masterVolume}
                      midiRef={chainsMidiRef}
                    />
                  </PaneBoundary>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
