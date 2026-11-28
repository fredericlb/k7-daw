// useTransportState.ts — what the transport buttons need beyond play and stop: arming for record, the loop
// button, whether the engine can answer yet, and the take to review. Every cause of a dead Play
// button is one flag: to whoever reaches for it they are one fact.

import type { EngineClient } from "@studio/engine-browser";
import { type EngineStore, useStoreState } from "@studio/engine-browser/store";
import { beatsToPosition } from "@studio/k7-wasm/timecode";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api } from "../api";
import { syncRunning } from "../components/EngineSyncFailedDialog";
import { projectLoading } from "../components/StartupBar";
import type { PanelTakes, TakesHost } from "../components/TakesView";
import type { TimelineHandle } from "../components/TimelineTab";
import type { SetStatus } from "../hooks/useLogs";
import type { RecInfo } from "../hooks/useProjectDoc";
import type { MidiTakeTarget } from "../hooks/useTakeRecording";
import { m } from "../paraglide/messages.js";
import { placementOf } from "../rows";
import { eventIdOf, takesEventOf } from "../takes";
import type {
  EngineLoadPhase,
  EngineSyncState,
  WebProject,
  WorkspaceInfo,
} from "../types";

interface UseTransportStateDeps {
  armed: string[];
  caret: {
    row: string;
    beat: number;
    trackId: string | null;
    tc: string | null;
    eventTc: string | null;
    selection: { tracks: string; from: string; to: string } | null;
  } | null;
  docRef: RefObject<WebProject | null>;
  engineBusy: boolean;
  engineLoad: EngineLoadPhase | null | undefined;
  engineReady: boolean;
  engineRef: RefObject<EngineClient | undefined>;
  engineSync: EngineSyncState | null;
  midiArmed: string | null;
  midiRolling: boolean;
  onTrackArm: (id: string) => void;
  playing: boolean;
  projectDoc: WebProject | null;
  recInfo: RecInfo;
  recordEnabled: boolean;
  reviewOn: { clip: string; track: string } | null;
  reviewedTake: string | null;
  rolling: boolean;
  setEngineLoad: Dispatch<SetStateAction<EngineLoadPhase | null | undefined>>;
  setStatus: SetStatus;
  setTakeStart: Dispatch<SetStateAction<number>>;
  store: EngineStore;
  takes: {
    host: TakesHost;
    active: boolean;
    midiTarget: RefObject<MidiTakeTarget | null>;
  };
  timelineRef: RefObject<TimelineHandle | null>;
  videoArmed: string | null;
  ws: WorkspaceInfo | null;
}

export function useTransportState(d: UseTransportStateDeps) {
  const {
    armed,
    caret,
    docRef,
    engineBusy,
    engineLoad,
    engineReady,
    engineRef,
    engineSync,
    midiArmed,
    midiRolling,
    onTrackArm,
    playing,
    projectDoc,
    recInfo,
    recordEnabled,
    reviewOn,
    reviewedTake,
    rolling,
    setEngineLoad,
    setStatus,
    setTakeStart,
    store,
    takes,
    timelineRef,
    videoArmed,
    ws,
  } = d;
  // Record pressed with NOTHING armed arms a track rather than leaving Play dead: the caret's, else the song's only one.
  const armForRecord = useCallback((): boolean => {
    if (armed.length || midiArmed || videoArmed) return true;
    const tracks = (docRef.current?.tracks ?? []).filter((t) => !t.generated);
    const id =
      caret?.trackId ?? (tracks.length === 1 ? (tracks[0]?.id ?? null) : null);
    if (!id) {
      setStatus(m["transport.noArm"]());
      return false;
    }
    onTrackArm(id);
    setStatus(m["transport.armed"]({ track: id }));
    return true;
  }, [armed, midiArmed, videoArmed, caret?.trackId, onTrackArm, setStatus]);
  const loopState = useStoreState(store, (s) => s.loop);
  // The transport's loop button: off when on; else the selection, or four bars from the playhead.
  const toggleTransportLoop = useCallback(() => {
    const e = engineRef.current;
    if (!e) return;
    if (loopState?.on) return e.loop(0, 0, false);
    if (caret?.selection) return timelineRef.current?.toggleLoop();
    const start = store.getSnapshot().playhead;
    const bars = (4 * recInfo.beatsPerBar * 60) / Math.max(1, recInfo.tempo);
    e.loop(start, start + bars, true);
  }, [loopState?.on, caret?.selection, store, recInfo, engineRef]);
  // An engine just ready may hold nothing yet: the request that binds it is what answers whether a load began (apps/k7-daw-backend/docs/file-engine.md).
  const [askingLoad, setAskingLoad] = useState(false);
  useEffect(() => {
    if (!engineReady) return;
    let live = true;
    setAskingLoad(true);
    void api
      .workspace()
      .then((w) => live && setEngineLoad(w.engineLoad ?? null))
      .catch(() => {})
      .finally(() => live && setAskingLoad(false));
    return () => {
      live = false;
      setAskingLoad(false);
    };
  }, [engineReady]);
  const waitingForEngine = !!ws?.activeProject && (!engineReady || askingLoad);
  // The project is sent only once its files are on the engine's machine, so Play waits for the copy too.
  const copyingToEngine = syncRunning(engineSync);

  // The take's start, taken on the edge `rolling` goes true; the snapshot is READ, never subscribed to.
  useEffect(() => {
    if (!rolling && !midiRolling) return;
    setTakeStart((store.getSnapshot().playhead * recInfo.tempo) / 60);
  }, [rolling, midiRolling, store, recInfo.tempo]);

  /** The take to review: the one ASKED for, else the newest the file service has written — the named one wins (docs/shell.md). */
  const reviewTake =
    reviewOn ??
    (ws?.lastTake &&
    ws.lastTake.clip !== reviewedTake &&
    !(recordEnabled && playing)
      ? ws.lastTake
      : null);
  /** Where that take sits on its lane — found by its MATERIAL, which is what the file service names it by. */
  const reviewPlaced = reviewTake
    ? placementOf(projectDoc, reviewTake.track, reviewTake.clip)
    : null;
  const reviewBeat = reviewPlaced?.start ?? null;
  // …and its takes, so the panel a recording ends on offers the takes mode as the clip panel does.
  const reviewTakes = useMemo((): PanelTakes | undefined => {
    if (!reviewTake || !reviewPlaced || !projectDoc) return undefined;
    const ev = takesEventOf(
      projectDoc,
      reviewTake.track,
      eventIdOf(reviewPlaced),
    );
    return ev
      ? {
          host: takes.host,
          ev,
          num: projectDoc.timeSigNumerator,
          den: projectDoc.timeSigDenominator,
        }
      : undefined;
  }, [reviewTake, reviewPlaced, projectDoc, takes.host]);
  const reviewEventAt =
    reviewBeat === null
      ? null
      : beatsToPosition(
          reviewBeat,
          projectDoc?.timeSigNumerator ?? 4,
          projectDoc?.timeSigDenominator ?? 4,
        );

  // Everything that makes the transport unable to answer, as one flag: to whoever is reaching for Play the two causes are one fact.
  const transportWaiting =
    engineBusy ||
    waitingForEngine ||
    copyingToEngine ||
    projectLoading(engineLoad);

  return {
    armForRecord,
    loopState,
    toggleTransportLoop,
    waitingForEngine,
    reviewTake,
    reviewBeat,
    reviewTakes,
    reviewEventAt,
    transportWaiting,
  };
}
