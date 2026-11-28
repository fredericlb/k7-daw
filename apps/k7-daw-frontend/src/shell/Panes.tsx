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
import type { TimelineHandle } from "../components/TimelineTab";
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
import { TimelinePane } from "./TimelinePane";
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
              <TimelinePane
                {...{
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
                }}
              />
              {/* The DESK: a page mounted for as long as the project declares it, its document outliving its screen (docs/shell.md). */}
              {turntablesSurface && (
                <div
                  {...paneProps("turntables")}
                  // The desk ends above the floating bar (docs/shell.md); a phone sets no variable and its bar is measured.
                  style={{
                    paddingBottom: `var(--k7-desk-foot, ${stripH + 12 + 8}px)`,
                  }}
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
