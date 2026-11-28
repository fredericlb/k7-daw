// useSongDoc.ts — what the shell reads off the compiled document, the engine's warnings placed on
// its lanes, the one-shot edits drawn before the document agrees, and the quiet command. The
// pending groups are let go by a fresh document's IDENTITY, never by its content.

import type { PendingEdit } from "@studio/k7-wasm/edit";
import type { CommandJournal } from "@studio/project-shell/project";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api } from "../api";
import {
  placeSubject,
  placeWarnings,
  warningSentence,
} from "../engineWarnings";
import type { useEngineLink } from "../hooks/useEngineLink";
import { useInstrumentStatus } from "../hooks/useInstrumentStatus";
import { useLatest } from "../hooks/useLatest";
import type { SetStatus, useLogs } from "../hooks/useLogs";
import { useProjectDoc } from "../hooks/useProjectDoc";
import { noteQuietRevision } from "../hooks/useRevision";
import { m } from "../paraglide/messages.js";
import { SHELL_SCOPE } from "../queries/client";
import type { useShellPanes } from "./useShellPanes";

interface UseSongDocDeps {
  connected: ReturnType<typeof useEngineLink>["connected"];
  engineRef: ReturnType<typeof useEngineLink>["engineRef"];
  engineWarnings: ReturnType<typeof useEngineLink>["engineWarnings"];
  inProjectRef: RefObject<(subject: string) => boolean>;
  midiLanesRef: RefObject<Set<string>>;
  openEvent: ReturnType<typeof useShellPanes>["openEvent"];
  pushLog: ReturnType<typeof useLogs>["pushLog"];
  reloadKey: number;
  setMidiArmed: Dispatch<SetStateAction<string | null>>;
  setStatus: SetStatus;
}

export function useSongDoc(d: UseSongDocDeps) {
  const {
    connected,
    engineRef,
    engineWarnings,
    inProjectRef,
    midiLanesRef,
    openEvent,
    pushLog,
    reloadKey,
    setMidiArmed,
    setStatus,
  } = d;
  // The compiled doc's slice of shell state (track order, mixer, the strudel gate), refetched on reloadKey.
  const {
    trackOrder,
    metronomeOn,
    metronomeLevel,
    recInfo,
    docTracks,
    doc: projectDoc,
    mixerStrips,
    midiSeqRef,
  } = useProjectDoc(SHELL_SCOPE, reloadKey, {
    // If the currently-armed track lost its sequence, disarm it.
    onMidiSeqs: (seqs) =>
      setMidiArmed((cur) =>
        cur && !seqs[cur] && !midiLanesRef.current.has(cur) ? null : cur,
      ),
  });
  // A module whose sampled instrument is not on the engine's machine is drawn in error, like one the engine refused.
  const instrumentWarnings = useInstrumentStatus(
    engineRef,
    connected,
    projectDoc,
    pushLog,
    setStatus,
  );
  // Every module warning as a sentence: the card's badge reads it, and the ones naming this project's tracks and modules are counted.
  const nodeWarnings = useMemo(
    () => ({
      ...Object.fromEntries(
        Object.entries(engineWarnings).map(([subject, message]) => [
          subject,
          warningSentence({ subject, message }),
        ]),
      ),
      ...instrumentWarnings,
    }),
    [engineWarnings, instrumentWarnings],
  );
  const placed = useMemo(
    () => placeWarnings(nodeWarnings, projectDoc),
    [nodeWarnings, projectDoc],
  );
  // The in-place warnings as sentences — what the Logs panel lists under Problems, and the header counts with `placed.count`.
  const placedSentences = useMemo(
    () =>
      Object.entries(nodeWarnings)
        .filter(([subject]) => placeSubject(subject, projectDoc) !== null)
        .map(([, sentence]) => sentence),
    [nodeWarnings, projectDoc],
  );
  // What one-shot commands are doing to the lanes, shown at once until the document agrees (pendingEdits.ts).
  const docRef = useLatest(projectDoc);
  inProjectRef.current = (subject) =>
    placeSubject(subject, docRef.current) !== null;
  // A MIDI take that made a new clip, and the lane's clips before it: the one not among them opens once the document shows it.
  const landedMidiRef = useRef<{ track: string; before: Set<string> } | null>(
    null,
  );
  useEffect(() => {
    const landed = landedMidiRef.current;
    if (!landed || !projectDoc) return;
    const clip = projectDoc.tracks
      .find((t) => t.id === landed.track)
      ?.clips.find((c) => c.type === "midi" && !landed.before.has(c.id));
    if (!clip) return;
    landedMidiRef.current = null;
    openEvent({
      kind: "clip",
      target: { kind: "clip", project: projectDoc, clip, track: landed.track },
    });
  }, [projectDoc, openEvent]);
  const [pendingGroups, setPendingGroups] = useState<
    { id: number; edits: PendingEdit[] }[]
  >([]);
  const pendingSeq = useRef(0);
  const pendingEdits = useMemo(
    () => pendingGroups.flatMap((g) => g.edits),
    [pendingGroups],
  );
  // …the groups whose command LANDED: the next document has them done, so it is what lets them go.
  const landedRef = useRef(new Set<number>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: the document's IDENTITY is the signal — a fresh one is the truth.
  useEffect(() => {
    if (!landedRef.current.size) return;
    const landed = landedRef.current;
    landedRef.current = new Set();
    setPendingGroups((g) => g.filter((x) => !landed.has(x.id)));
  }, [projectDoc]);
  // Its tempo and time signature as one stable value: every curve card below reads it through context.
  const songClock = useMemo(
    () => ({
      tempo: recInfo.tempo,
      num: recInfo.beatsPerBar,
      den: recInfo.beatUnit,
    }),
    [recInfo.tempo, recInfo.beatsPerBar, recInfo.beatUnit],
  );
  /** The metronome, optimistically: the click flips the icon, the command follows, and the DOC decides — the mute/solo rule (hooks/useTrackControls.ts). */
  const [optMetronome, setOptMetronome] = useState<boolean | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the doc's IDENTITY is the signal — a fresh one takes the override back, whatever it says.
  useEffect(() => setOptMetronome(null), [projectDoc]);

  // Mixer / graph edits run the same backend commands but must NOT bump reloadKey, and ask for no graph (`want: []`) — docs/shell.md.
  const quietCommandFiles = useCallback(
    async (line: string, journal?: CommandJournal) => {
      pushLog("cmd", `› ${line}`);
      try {
        const { output, changed, rev, revBefore } = await api.command(line, {
          want: [],
          journal,
        });
        // Adopted quietly when nothing else moved since — then the tick does not turn a knob into a wave of re-reads.
        if (rev) noteQuietRevision(rev, revBefore);
        if (output.length) setStatus(output.join("  ·  "));
        for (const o of output) pushLog("info", o);
        // What it wrote, for a caller that reloads after it; a quiet command itself reloads nothing.
        return changed;
      } catch (e) {
        setStatus(
          m["status.commandFailed"]({ message: (e as Error).message }),
          "error",
        );
        return undefined;
      }
    },
    [pushLog],
  );
  // The same, for the many callers that only fire it.
  const quietCommand = useCallback(
    async (line: string, journal?: CommandJournal) =>
      void (await quietCommandFiles(line, journal)),
    [quietCommandFiles],
  );

  return {
    trackOrder,
    metronomeOn,
    metronomeLevel,
    recInfo,
    docTracks,
    projectDoc,
    mixerStrips,
    midiSeqRef,
    nodeWarnings,
    placed,
    placedSentences,
    docRef,
    landedMidiRef,
    setPendingGroups,
    pendingSeq,
    pendingEdits,
    landedRef,
    songClock,
    optMetronome,
    setOptMetronome,
    quietCommandFiles,
    quietCommand,
  };
}
