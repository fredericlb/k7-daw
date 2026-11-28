// useMidiAndTakes.ts — MIDI and takes, which the browser records: the lanes a midi-in node feeds, the armed
// lane's device, a take INTO an open event and Web MIDI capture. The graph read here moves only
// when a reload could have moved the chains.

import type { EngineClient, TransportAction } from "@studio/engine-browser";
import type { EngineStore } from "@studio/engine-browser/store";
import type { CommandJournal } from "@studio/project-shell/project";
import { showToast } from "@studio/project-shell/toast";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useMidiRecording } from "../hooks/useMidiRecording";
import type { RecInfo } from "../hooks/useProjectDoc";
import { useProjectTasks } from "../hooks/useProjectTasks";
import { useTakeRecording } from "../hooks/useTakeRecording";
import { midiInDeviceFor, midiInLanes, midiInPlayed } from "../midiIn";
import { m } from "../paraglide/messages.js";
import { SHELL_SCOPE } from "../queries/client";
import { useGraph } from "../queries/graph";
import type { WebProject, WorkspaceInfo } from "../types";
import type { GraphSlot } from "../ui/commands/context";

interface UseMidiAndTakesDeps {
  bumpReload: () => void;
  chainsKey: number;
  docRef: RefObject<WebProject | null>;
  engineRef: RefObject<EngineClient | undefined>;
  landedMidiRef: RefObject<{ track: string; before: Set<string> } | null>;
  midiArmed: string | null;
  midiLanesRef: RefObject<Set<string>>;
  midiRecord: boolean;
  projectDoc: WebProject | null;
  quietCommand: (line: string, journal?: CommandJournal) => Promise<undefined>;
  recInfo: RecInfo;
  recPlaying: boolean;
  recRecordEnabled: boolean;
  reloadKey: number;
  seek: (seconds: number) => void;
  setGraphSlot: Dispatch<SetStateAction<GraphSlot | null>>;
  setMidiRecord: Dispatch<SetStateAction<boolean>>;
  store: EngineStore;
  takeActiveRef: RefObject<boolean>;
  transport: (a: TransportAction) => void;
  ws: WorkspaceInfo | null;
}

export function useMidiAndTakes(d: UseMidiAndTakesDeps) {
  const {
    bumpReload,
    chainsKey,
    docRef,
    engineRef,
    landedMidiRef,
    midiArmed,
    midiLanesRef,
    midiRecord,
    projectDoc,
    quietCommand,
    recInfo,
    recPlaying,
    recRecordEnabled,
    reloadKey,
    seek,
    setGraphSlot,
    setMidiRecord,
    store,
    takeActiveRef,
    transport,
    ws,
  } = d;
  // The shell's own read of the graph moves only when a reload could have moved the CHAINS: the key in force when one last did.
  const chainsAt = useRef({ chains: chainsKey, key: reloadKey });
  if (chainsAt.current.chains !== chainsKey)
    chainsAt.current = { chains: chainsKey, key: reloadKey };
  const { graph: shellGraph } = useGraph(SHELL_SCOPE, chainsAt.current.key);
  // The lanes a midi-in node feeds, off that graph: they arm even while they hold no sequence.
  const midiLanes = useMemo(
    () => (shellGraph ? midiInLanes(shellGraph) : midiLanesRef.current),
    [shellGraph],
  );
  midiLanesRef.current = midiLanes;
  // The armed lane's MIDI device: the midi-in node wired to it, read off the graph — apps/k7-daw-wasm/song/docs/midiIn.md.
  const midiInAny = useMemo(
    () =>
      !!shellGraph &&
      Object.values(shellGraph.chains)
        .flatMap((c) => c.use)
        .some((st) => st.device !== undefined),
    [shellGraph],
  );
  // The instruments a keyboard is wired straight into, played live with no lane armed (apps/k7-daw-wasm/song/docs/midiIn.md).
  const midiPlayed = useMemo(
    () => (shellGraph ? midiInPlayed(shellGraph) : []),
    [shellGraph],
  );
  const midiIn = useMemo(
    () => ({
      any: midiInAny,
      device:
        shellGraph && midiArmed ? midiInDeviceFor(shellGraph, midiArmed) : null,
    }),
    [midiInAny, shellGraph, midiArmed],
  );
  // `runCommand` is defined below and calls THIS, so a local command reaches it through a ref rather than a closure.
  const runCommandRef = useRef<
    (
      line: string,
      outcome?: { ok: boolean },
      journal?: CommandJournal,
    ) => Promise<void>
  >(async () => {});
  // The takes view's record button: a take INTO the open event rather than onto its lane (song docs/takes.md).
  const takes = useTakeRecording({
    store,
    engine: () => engineRef.current ?? null,
    runCommand: (line) => runCommandRef.current(line),
    playing: recPlaying,
    transport,
    seek,
    midiArmed,
    midiRecord,
    setMidiRecord,
    num: projectDoc?.timeSigNumerator ?? 4,
    den: projectDoc?.timeSigDenominator ?? 4,
    tempo: recInfo.tempo,
    projectPath: ws?.activeProject ?? ".",
    onLanded: () => bumpReload(),
  });
  takeActiveRef.current = takes.active;
  // The open project's tasks — the timeline flags those with a timecode in its ruler.
  const projectTasks = useProjectTasks(ws?.activeProject ?? null);
  // Web MIDI capture, driven by the MIDI record + play + a MIDI-armed track, and the device picker's data.
  const { midiInputs, openMidiInputs, liveTake } = useMidiRecording({
    store,
    tempo: recInfo.tempo,
    // Either record captures the MIDI-armed lane: the main one is what a take is, the MIDI one a browser-only take.
    midiRecordEnabled: midiRecord || recRecordEnabled,
    playing: recPlaying,
    midiArmed,
    quietCommand,
    midiDevice: midiIn.device,
    onNoMidiIn: (track) =>
      showToast({ message: m["midi.noMidiIn"]({ track }), variant: "error" }),
    takeTarget: takes.midiTarget,
    onTakePass: (t, pass) =>
      void runCommandRef.current(
        `event take midi ${t.track} ${t.at} ${JSON.stringify(pass)}`,
      ),
    onLiveMidi: (track, data) => {
      engineRef.current?.liveMidi(track, data);
    },
    played: midiPlayed,
    // A take of no notes lands nothing: the live roll it was drawn on goes with it.
    onEmptyTake: () => setGraphSlot((s) => (s?.kind === "midiTake" ? null : s)),
    onLanded: (lane) => {
      // The take's clip opens in the event panel, as an audio take opens its review.
      landedMidiRef.current = {
        track: lane,
        before: new Set(
          docRef.current?.tracks
            .find((t) => t.id === lane)
            ?.clips.map((c) => c.id) ?? [],
        ),
      };
      bumpReload();
    },
  });
  // A project with a midi-in node asks for MIDI access at once, and again on each press of a dropdown — apps/k7-daw-wasm/song/docs/midiIn.md.
  useEffect(() => {
    if (!midiIn.any) return;
    void openMidiInputs();
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest("select"))
        void openMidiInputs();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [midiIn.any, openMidiInputs]);
  const midiDevices = useMemo(
    () => midiInputs.map((d) => d.name),
    [midiInputs],
  );

  return {
    shellGraph,
    runCommandRef,
    takes,
    projectTasks,
    openMidiInputs,
    liveTake,
    midiDevices,
  };
}
