// useTimelineDocument.ts — the document the pane draws: the song, or the one timeline open in it, which the
// engine is then told to play. Only a CHANGE is sent, and a pane leaving a timeline gives the
// song back.

import { useEffect, useMemo, useRef, useState } from "react";
import { usePaneProjectDoc } from "../../queries/projectDoc";
import type { PaneCommands } from "../../state/paneCommands";
import type { useVerbs } from "../../state/shellStore";
import { followRename, timelineView } from "../../timelineView";
import type { WebVideoTrack } from "../../types";
import { type Caret, NO_VIDEO, type Selection } from "./shared";

interface UseTimelineDocumentDeps {
  cmds: Partial<PaneCommands>;
  onNewTrack: (() => void) | undefined;
  onSeek: ReturnType<typeof useVerbs>["seek"];
  readOnly: boolean;
  reloadKey: number;
  songVideoTracks: WebVideoTrack[];
  timelineVideoTracks: Record<string, WebVideoTrack[]> | undefined;
}

export function useTimelineDocument(d: UseTimelineDocumentDeps) {
  const {
    cmds,
    onNewTrack,
    onSeek,
    readOnly,
    reloadKey,
    songVideoTracks,
    timelineVideoTracks,
  } = d;
  // The shared document at this reload key, re-asked on a backoff while the service is not answering (queries/projectDoc.ts).
  const { doc: songDoc, failure } = usePaneProjectDoc(reloadKey);
  // Which of the project's timelines the pane draws, null for the song: session state, never written (timelineView.ts).
  const [openTimeline, setOpenTimeline] = useState<string | null>(null);
  const { doc: proj, timeline: shownTimeline } = useMemo(
    () => timelineView(songDoc, openTimeline),
    [songDoc, openTimeline],
  );
  // The engine plays what the pane shows: the open timeline alone from its start, else the song (timeline play).
  const onTimelinePlay = cmds.timelinePlay;
  // The song is what a project opens on, so only a CHANGE of timeline is sent; a pane leaving one gives the song back.
  const sentTimeline = useRef<string | null>(null);
  useEffect(() => {
    if (readOnly || !onTimelinePlay) return;
    if (openTimeline === sentTimeline.current) return;
    sentTimeline.current = openTimeline;
    onTimelinePlay(openTimeline);
    if (openTimeline) onSeek?.(0);
  }, [openTimeline, onTimelinePlay, readOnly, onSeek]);
  const playRef = useRef(onTimelinePlay);
  playRef.current = onTimelinePlay;
  useEffect(
    () => () => {
      if (sentTimeline.current !== null) playRef.current?.(null);
    },
    [],
  );
  // A renamed timeline stays open under its new name; a removed one gives the pane back to Main.
  const timelineIds = useMemo(
    () => (songDoc?.timelines ?? []).map((t) => t.id),
    [songDoc],
  );
  const lastIds = useRef<string[]>([]);
  useEffect(() => {
    const before = lastIds.current;
    lastIds.current = timelineIds;
    setOpenTimeline((open) => followRename(open, before, timelineIds));
  }, [timelineIds]);
  // A timeline's own picture lanes, which draw on the song's of their name wherever it is placed.
  const videoTracks = shownTimeline
    ? (timelineVideoTracks?.[shownTimeline.id] ?? NO_VIDEO)
    : songVideoTracks;
  // In a timeline's view a new lane is that timeline's.
  const onNewLane =
    shownTimeline && !readOnly && cmds.newTimelineLane
      ? () => cmds.newTimelineLane?.(shownTimeline.id)
      : onNewTrack;
  const error = failure ? failure.message : null;
  const [caret, setCaret] = useState<Caret>({ row: "", beat: 0 });
  const [sel, setSel] = useState<Selection | null>(null);

  return {
    songDoc,
    setOpenTimeline,
    proj,
    shownTimeline,
    videoTracks,
    onNewLane,
    error,
    caret,
    setCaret,
    sel,
    setSel,
  };
}
