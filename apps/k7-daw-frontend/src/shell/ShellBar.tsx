// ShellBar.tsx — the floating transport bar: the transport (or the output's record button),
// the minimap, the metronome, the meter and the command bar's button. Its own pane boundary,
// so a fault in it leaves the panes up.

import type { TransportAction } from "@studio/engine-browser";
import type { Dispatch, ReactElement, SetStateAction } from "react";
import type { MinimapItem } from "../components/Minimap";
import type { GitHandle } from "../git/useGitState";
import type { useEngineLink } from "../hooks/useEngineLink";
import type { SetStatus } from "../hooks/useLogs";
import type { useProjectDoc } from "../hooks/useProjectDoc";
import { PaneBoundary } from "../PaneBoundary";
import type { ShellStore } from "../state/shellStore";
import type { WebAltChoice, WebAutomationLane } from "../types";
import type { ShellLayout } from "../useIsMobile";
import { FloatingBar } from "./FloatingBar";
import { unsavedCount } from "./HeaderGit";
import { RailChevron } from "./RailChevron";
import type { useCommandRunner } from "./useCommandRunner";
import type { useMidiAndTakes } from "./useMidiAndTakes";
import type { useShellPanes } from "./useShellPanes";
import type { useTransportState } from "./useTransportState";

interface ShellBarDeps {
  armForRecord: ReturnType<typeof useTransportState>["armForRecord"];
  caret: {
    row: string;
    beat: number;
    trackId: string | null;
    tc: string | null;
    eventTc: string | null;
    selection: { tracks: string; from: string; to: string } | null;
  } | null;
  engineRef: ReturnType<typeof useEngineLink>["engineRef"];
  gitHandle: GitHandle;
  gitWorkspace: string;
  isMobile: boolean;
  laneNodes: {
    alternatives: Record<string, WebAltChoice> | undefined;
    frozen: Record<string, "at" | "inside"> | undefined;
    autoFrozen: Record<string, string> | undefined;
    autoFreezeWaiting: Record<string, string> | undefined;
    automation: Record<string, WebAutomationLane[]>;
  };
  layoutKind: ShellLayout;
  loopState: ReturnType<typeof useTransportState>["loopState"];
  masterMeter: ReactElement;
  metronomeIsOn: boolean;
  metronomeLevel: ReturnType<typeof useProjectDoc>["metronomeLevel"];
  midiArmed: string | null;
  noArrangement: ReturnType<typeof useShellPanes>["noArrangement"];
  openItem: MinimapItem | null;
  openMidiInputs: ReturnType<typeof useMidiAndTakes>["openMidiInputs"];
  outputRecord: {
    recording: boolean;
    filing: boolean;
    ready: boolean;
    onToggle: () => void;
  } | null;
  paneError: (name: string, e: Error) => void;
  playing: boolean;
  portrait: boolean;
  problemCount: number;
  railOpen: boolean;
  recInfo: ReturnType<typeof useProjectDoc>["recInfo"];
  recordEnabled: boolean;
  recordWithoutArm: boolean;
  reloadKey: number;
  rulerSeconds: boolean;
  runCommand: ReturnType<typeof useCommandRunner>["runCommand"];
  seek: (seconds: number) => void;
  setRailOpen: Dispatch<SetStateAction<boolean>>;
  setStatus: SetStatus;
  shell: ShellStore;
  showTransport: ReturnType<typeof useShellPanes>["showTransport"];
  stripRef: ReturnType<typeof useShellPanes>["stripRef"];
  summonBar: () => void;
  toggleMetronome: () => undefined;
  toggleTransportLoop: ReturnType<
    typeof useTransportState
  >["toggleTransportLoop"];
  transport: (a: TransportAction) => void;
  transportWaiting: ReturnType<typeof useTransportState>["transportWaiting"];
}

export function ShellBar(d: ShellBarDeps) {
  const {
    armForRecord,
    caret,
    engineRef,
    gitHandle,
    gitWorkspace,
    isMobile,
    laneNodes,
    layoutKind,
    loopState,
    masterMeter,
    metronomeIsOn,
    metronomeLevel,
    midiArmed,
    noArrangement,
    openItem,
    openMidiInputs,
    outputRecord,
    paneError,
    playing,
    portrait,
    problemCount,
    railOpen,
    recInfo,
    recordEnabled,
    recordWithoutArm,
    reloadKey,
    rulerSeconds,
    runCommand,
    seek,
    setRailOpen,
    setStatus,
    shell,
    showTransport,
    stripRef,
    summonBar,
    toggleMetronome,
    toggleTransportLoop,
    transport,
    transportWaiting,
  } = d;
  const bar = (
    <PaneBoundary
      floating
      name="transport bar"
      resetKey={reloadKey}
      onError={paneError}
    >
      <FloatingBar
        layout={layoutKind}
        noOverview={isMobile && portrait}
        railChevron={
          isMobile ? (
            <RailChevron
              className="float pointer-events-auto h-14 items-center rounded-full p-1.5"
              open={railOpen}
              onToggle={() => setRailOpen((o) => !o)}
              unsaved={gitWorkspace ? unsavedCount(gitHandle) : 0}
              problems={problemCount}
            />
          ) : undefined
        }
        runCommand={runCommand}
        onCommandBar={summonBar}
        recInfo={recInfo}
        clockSeconds={rulerSeconds}
        onClock={() =>
          shell.getState().setRulerSeconds(!shell.getState().rulerSeconds)
        }
        meter={masterMeter}
        hidden={false}
        rootRef={stripRef}
        transport={
          showTransport
            ? {
                playing,
                transportWaiting,
                recordWithoutArm,
                transport,
                noArrangement,
                recordEnabled,
                midiArmed,
                openMidiInputs,
                setStatus,
                engineRef,
                armForRecord,
                loopOn: !!loopState?.on,
                onLoop: toggleTransportLoop,
                output: outputRecord ?? undefined,
              }
            : null
        }
        output={!showTransport && noArrangement ? outputRecord : null}
        map={
          noArrangement
            ? null
            : {
                // Same map the timeline builds its rows from — a row it skipped would put every lane below it out.
                automation: laneNodes.automation,
                caret,
                highlight: openItem,
                onSeek: seek,
              }
        }
        metronome={{
          on: metronomeIsOn,
          level: metronomeLevel,
          onToggle: toggleMetronome,
          onLevel: (v) => void runCommand(`transport metronome volume ${v}`),
        }}
      />
    </PaneBoundary>
  );
  return bar;
}
