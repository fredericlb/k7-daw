// useRecordingSlot.ts — a take rolling takes the event panel, one way: it stays when the take ends, until
// its close button. Also whether record is on with nothing armed, and the wait for the file
// service to say a take landed.

import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from "react";
import { useLatest } from "../hooks/useLatest";
import type { Panel } from "../routes";
import type { GraphSlot } from "../ui/commands/context";

interface UseRecordingSlotDeps {
  armed: string[];
  midiArmed: string | null;
  midiRecord: boolean;
  playing: boolean;
  recordEnabled: boolean;
  setGraphSlot: Dispatch<SetStateAction<GraphSlot | null>>;
  setPanel: (next: Panel | null) => void;
  videoArmed: string | null;
}

export function useRecordingSlot(d: UseRecordingSlotDeps) {
  const {
    armed,
    midiArmed,
    midiRecord,
    playing,
    recordEnabled,
    setGraphSlot,
    setPanel,
    videoArmed,
  } = d;
  // A take rolling (record enabled AND playing) shows it in the event panel, one-way: it STAYS when the take ends, only the × closes it.
  const rolling = recordEnabled && playing;
  // A MIDI take rolling, from either record: the browser captures the armed lane whether or not the engine records.
  const midiRolling = playing && (midiRecord || recordEnabled) && !!midiArmed;
  /** A take just stopped and the file service has not said so yet — the poll quickens until it does, or gives up after 15 s. */
  const [awaitingTake, setAwaitingTake] = useState(false);
  const wasRolling = useRef(false);
  useEffect(() => {
    const ended = wasRolling.current && !rolling;
    wasRolling.current = rolling;
    if (!ended) return;
    setAwaitingTake(true);
    const id = setTimeout(() => setAwaitingTake(false), 15000);
    return () => clearTimeout(id);
  }, [rolling]);
  /** Record is on and nothing is armed — no audio lane, no MIDI lane, no picture lane — so rolling would capture nothing. */
  const recordWithoutArm =
    (recordEnabled || midiRecord) && !armed.length && !midiArmed && !videoArmed;
  // …read by the command path through a ref, so the transport callbacks are not rebuilt on every arm.
  const recordWithoutArmRef = useLatest(recordWithoutArm);
  // A take of the takes view is drawn THERE, so the record panel must not take its slot; set by useTakeRecording below.
  const takeActiveRef = useRef(false);
  // An audio take shows its envelope; a take of a MIDI lane alone shows its notes instead.
  const takeSlot = armed.length || !midiRolling ? "recording" : "midiTake";
  useEffect(() => {
    if ((!rolling && !midiRolling) || takeActiveRef.current) return;
    setGraphSlot((s) => (s?.kind === takeSlot ? s : { kind: takeSlot }));
    setPanel("event");
  }, [rolling, midiRolling, takeSlot]);

  return {
    rolling,
    midiRolling,
    awaitingTake,
    setAwaitingTake,
    recordWithoutArm,
    recordWithoutArmRef,
    takeActiveRef,
  };
}
