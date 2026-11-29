// DockBody.tsx — what the dock shows: the Events panel, the Mixer or one lane's chain. ONE component
// for the three, since the Mixer and the caret's chain are the same elements at the same place:
// switching between them keeps the graph panel mounted.

import type { PluginParamsStore } from "@studio/engine-browser/params";
import type { CommandJournal } from "@studio/project-shell/project";
import { DockHint, DockStatus } from "@studio/ui/editor-dock";
import type { Dispatch, RefObject, SetStateAction } from "react";
import {
  type AudioClipHandle,
  AudioClipPanel,
} from "../components/AudioClipPanel";
import { ClipView } from "../components/ClipView";
import { GraphPanel } from "../components/GraphPanel";
import { MasteringTab } from "../components/MasteringTab";
import { MidiTakeRoll } from "../components/MidiTakeRoll";
import type { RollHandle } from "../components/PianoRoll";
import { SeqGridPane } from "../components/SeqGridPane";
import { TrackModulesPane } from "../components/TrackModulesPane";
import type { ClipGridHandle } from "../gridCaret";
import type { EditorDockState } from "../hooks/useEditorDock";
import type { useEngineLink } from "../hooks/useEngineLink";
import type { SetStatus } from "../hooks/useLogs";
import type { useProjectDoc } from "../hooks/useProjectDoc";
import type { useTrackControls } from "../hooks/useTrackControls";
import { PaneBoundary } from "../PaneBoundary";
import { m } from "../paraglide/messages.js";
import type { GraphSlot } from "../ui/commands/context";
import type { useCardProps } from "./useCardProps";
import type { useCommandRunner } from "./useCommandRunner";
import type { useGraphActions } from "./useGraphActions";
import type { useMidiAndTakes } from "./useMidiAndTakes";
import type { useProjectSurfaces } from "./useProjectSurfaces";
import type { useShellPanes } from "./useShellPanes";
import type { useTransportState } from "./useTransportState";

interface DockBodyDeps {
  bumpReload: () => void;
  caret: {
    row: string;
    beat: number;
    trackId: string | null;
    tc: string | null;
    eventTc: string | null;
    selection: { tracks: string; from: string; to: string } | null;
  } | null;
  clipGridRef: RefObject<ClipGridHandle | null>;
  closeDock: ReturnType<typeof useShellPanes>["closeDock"];
  dock: EditorDockState;
  dockSlot: ReturnType<typeof useShellPanes>["dockSlot"];
  graphHostProps: ReturnType<typeof useCardProps>["graphHostProps"];
  graphSlot: GraphSlot | null;
  insertIntoChain: ReturnType<typeof useGraphActions>["insertIntoChain"];
  liveCardProps: ReturnType<typeof useCardProps>["liveCardProps"];
  liveTake: ReturnType<typeof useMidiAndTakes>["liveTake"];
  locked: boolean;
  masteringSurface: ReturnType<typeof useProjectSurfaces>["masteringSurface"];
  mixerStrips: ReturnType<typeof useProjectDoc>["mixerStrips"];
  onLaneToggle: (
    id: string,
    control: "mute" | "solo" | "arm" | "highlight",
  ) => void;
  onTrackSet: ReturnType<typeof useTrackControls>["onTrackSet"];
  paneError: (name: string, e: Error) => void;
  pluginParamsStore: PluginParamsStore;
  previewNote: (track: string, key: number, vel: number) => void | undefined;
  projectDoc: ReturnType<typeof useProjectDoc>["doc"];
  quietCommand: (line: string, journal?: CommandJournal) => Promise<undefined>;
  recInfo: ReturnType<typeof useProjectDoc>["recInfo"];
  recordEnabled: boolean;
  reloadKey: number;
  reviewBeat: ReturnType<typeof useTransportState>["reviewBeat"];
  reviewEventAt: ReturnType<typeof useTransportState>["reviewEventAt"];
  reviewTake: ReturnType<typeof useTransportState>["reviewTake"];
  reviewTakes: ReturnType<typeof useTransportState>["reviewTakes"];
  rollRef: RefObject<RollHandle | null>;
  rolling: boolean;
  runCommand: ReturnType<typeof useCommandRunner>["runCommand"];
  setClipSel: Dispatch<SetStateAction<boolean>>;
  setMaster: (db: number, live?: boolean) => undefined;
  setPluginParam: ReturnType<typeof useEngineLink>["setPluginParam"];
  setReviewOn: Dispatch<SetStateAction<{ clip: string; track: string } | null>>;
  setReviewedTake: Dispatch<SetStateAction<string | null>>;
  setRollMode: Dispatch<
    SetStateAction<"create" | "remove" | "select" | "takes" | null>
  >;
  setStatus: SetStatus;
  setWaveView: Dispatch<
    SetStateAction<"list" | "onsets" | "standard" | "takes" | "warp" | null>
  >;
  takeStart: number;
  takes: ReturnType<typeof useMidiAndTakes>["takes"];
  trackCurves: boolean;
  trackOrder: ReturnType<typeof useProjectDoc>["trackOrder"];
  watchPluginParams: ReturnType<typeof useEngineLink>["watchPluginParams"];
  waveRef: RefObject<AudioClipHandle | null>;
}

export function DockBody(d: DockBodyDeps) {
  const {
    bumpReload,
    caret,
    clipGridRef,
    closeDock,
    dock,
    dockSlot,
    graphHostProps,
    graphSlot,
    insertIntoChain,
    liveCardProps,
    liveTake,
    locked,
    masteringSurface,
    mixerStrips,
    onLaneToggle,
    onTrackSet,
    paneError,
    pluginParamsStore,
    previewNote,
    projectDoc,
    quietCommand,
    recInfo,
    recordEnabled,
    reloadKey,
    reviewBeat,
    reviewEventAt,
    reviewTake,
    reviewTakes,
    rollRef,
    rolling,
    runCommand,
    setClipSel,
    setMaster,
    setPluginParam,
    setReviewOn,
    setReviewedTake,
    setRollMode,
    setStatus,
    setWaveView,
    takeStart,
    takes,
    trackCurves,
    trackOrder,
    watchPluginParams,
    waveRef,
  } = d;
  // The Events panel: the empty state, the clip, the live take and the take just filed (the editors inside are the clip view's).
  const eventsBody = (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      {(!dockSlot || dockSlot.kind === "trackModules") && (
        <>
          <DockStatus>{m["panel.eventEmptyTitle"]()}</DockStatus>
          <DockHint text={m["panel.eventEmpty"]()} />
        </>
      )}
      {dockSlot?.kind === "grid" && (
        <PaneBoundary
          name="sequence grid"
          resetKey={reloadKey}
          onError={paneError}
        >
          <SeqGridPane
            path={dockSlot.path}
            onChanged={bumpReload}
            setStatus={setStatus}
            reloadKey={reloadKey}
          />
        </PaneBoundary>
      )}
      {dockSlot?.kind === "clip" && (
        <PaneBoundary name="clip view" resetKey={reloadKey} onError={paneError}>
          <ClipView
            target={dockSlot.target}
            onClose={closeDock}
            // The takes mode's record button and files; a locked shell records nothing, so it offers no takes.
            takesHost={locked ? undefined : takes.host}
            // The caret's three verbs and the loop it sets, pointed at whichever grid this pane is drawing.
            caretRef={clipGridRef}
            onSelection={setClipSel}
            // …and the ear. Straight down the engine's socket: a note heard is not an edit, so it is journalled nowhere.
            onPreviewNote={previewNote}
            waveRef={waveRef}
            onWaveView={setWaveView}
            rollRef={rollRef}
            onRollMode={setRollMode}
          />
        </PaneBoundary>
      )}
      {dockSlot?.kind === "midiTake" && liveTake && (
        <PaneBoundary name="midi take" resetKey={reloadKey} onError={paneError}>
          <MidiTakeRoll
            take={liveTake}
            trackName={recInfo.names[liveTake.lane] ?? liveTake.lane}
            beatsPerBar={recInfo.beatsPerBar}
            countInBeats={
              recordEnabled ? recInfo.countIn * recInfo.beatsPerBar : 0
            }
            onStop={() => void runCommand("transport stop")}
          />
        </PaneBoundary>
      )}
      {dockSlot?.kind === "recording" && (
        <PaneBoundary
          name="audio clip"
          resetKey={reloadKey}
          onError={paneError}
        >
          <AudioClipPanel
            clip={rolling ? null : (reviewTake?.clip ?? null)}
            track={reviewTake?.track ?? ""}
            rolling={rolling}
            tempo={recInfo.tempo}
            beatsPerBar={recInfo.beatsPerBar}
            countIn={recInfo.countIn}
            startBeat={takeStart}
            // Where the clip on screen actually SITS on its lane, asked of the document.
            placedAt={reviewBeat ?? takeStart}
            // …and as a timecode, without which trim and the window drag have no event to write.
            eventAt={rolling ? null : reviewEventAt}
            // …and its takes, so the takes mode is there the moment the recording ends.
            takes={rolling ? undefined : reviewTakes}
            trackOrder={trackOrder}
            trackNames={recInfo.names}
            onStop={() => void runCommand("transport stop")}
            onClose={() => {
              setReviewOn(null);
              if (reviewTake) setReviewedTake(reviewTake.clip);
              closeDock();
            }}
            // The event goes and the file stays: one Ctrl+Z brings the take back.
            onDiscard={
              !rolling && reviewTake && reviewEventAt
                ? () => {
                    void runCommand(
                      `event remove ${reviewTake.track} ${reviewEventAt}`,
                    );
                    setReviewOn(null);
                    setReviewedTake(reviewTake.clip);
                    closeDock();
                  }
                : undefined
            }
          />
        </PaneBoundary>
      )}
    </div>
  );

  // The Mixer, in the dock: the strips side by side, the Master section after them.
  const mixerBody = (
    <PaneBoundary name="graph panel" resetKey={reloadKey} onError={paneError}>
      <GraphPanel
        {...graphHostProps}
        trackId={null}
        strips={mixerStrips}
        masterVolume={projectDoc?.masterVolume}
        onMaster={setMaster}
        master={
          masteringSurface ? (
            <MasteringTab
              surface={masteringSurface}
              paramsStore={pluginParamsStore}
              setPluginParam={setPluginParam}
              watchPluginParams={watchPluginParams}
              command={quietCommand}
            />
          ) : null
        }
      />
    </PaneBoundary>
  );

  // The chain, in the dock: one lane's signal path, or the caret track's while no lane was opened (the chain editor replaces it).
  const chainBody =
    graphSlot?.kind === "trackModules" ? (
      <PaneBoundary
        name="lane modules"
        resetKey={reloadKey}
        onError={paneError}
      >
        <TrackModulesPane
          {...liveCardProps}
          trackId={graphSlot.trackId}
          onTrackToggle={onLaneToggle}
          onTrackSet={onTrackSet}
          onEdgeInsert={locked ? undefined : insertIntoChain}
          showCurves={trackCurves}
          onToggleCurves={() => void runCommand("ui curves")}
          onStatus={(message) => setStatus(message)}
          onTrackInput={(kind) =>
            void runCommand(`track input ${graphSlot.trackId} ${kind}`)
          }
        />
      </PaneBoundary>
    ) : (
      <PaneBoundary name="graph panel" resetKey={reloadKey} onError={paneError}>
        <GraphPanel {...graphHostProps} trackId={caret?.trackId ?? null} />
      </PaneBoundary>
    );

  const dockBody =
    dock.occupant === "mixer"
      ? mixerBody
      : dock.occupant === "chain"
        ? chainBody
        : eventsBody;

  return dockBody;
}
