// useProjectSurfaces.ts — the views the open project declares in `surfaces/`, the picture it composites and
// the desk's engine side. A surface MOUNTS its pane for as long as it is declared, so these flags
// decide what exists, never what is drawn.

import type { EngineClient, EngineUrl } from "@studio/engine-browser";
import type { PluginParamsStore } from "@studio/engine-browser/params";
import type { EngineStore } from "@studio/engine-browser/store";
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { type FloatState, loadFloat, saveFloat } from "../floatingRect";
import { useLatest } from "../hooks/useLatest";
import type { SetStatus } from "../hooks/useLogs";
import { useRemoteHolds } from "../hooks/useRemoteHolds";
import { useSurfaces } from "../hooks/useSurfaces";
import { useTurntableDeck } from "../hooks/useTurntableDeck";
import { useVideoDoc } from "../hooks/useVideoDoc";
import { useVideoEdits } from "../hooks/useVideoEdits";
import type { Setter } from "../state/overlaySlice";
import type { WebVideoTrack, WorkspaceInfo } from "../types";
import { videoSpans } from "../videoSpans";

/** One frozen empty list for a song with no picture, which is most of them: it keeps the timeline's row memo cold. */
const EMPTY_VIDEO_TRACKS: WebVideoTrack[] = [];
// One key for every song: where the picture's window sits is a habit of this screen (floatingRect.ts).
const VIEWPORT_FLOAT_KEY = "k7.viewportWindow";

interface UseProjectSurfacesDeps {
  bumpReload: () => void;
  engineReady: boolean;
  engineRef: RefObject<EngineClient | undefined>;
  engineUrl: EngineUrl;
  pluginParamsStore: PluginParamsStore;
  reloadKey: number;
  setPictureShown: Setter<boolean>;
  setStatus: SetStatus;
  store: EngineStore;
  surfacesKey: number;
  watchPluginParams: (id: string, on: boolean) => void;
  ws: WorkspaceInfo | null;
}

export function useProjectSurfaces(d: UseProjectSurfacesDeps) {
  const {
    bumpReload,
    engineReady,
    engineRef,
    engineUrl,
    pluginParamsStore,
    reloadKey,
    setPictureShown,
    setStatus,
    store,
    surfacesKey,
    watchPluginParams,
    ws,
  } = d;
  // The special views this PROJECT declares (`surfaces/`), and the engine as a desk sees it — both cheap and unconditional.
  const { surfaces } = useSurfaces(surfacesKey);
  const masteringSurface = useMemo(
    () =>
      surfaces.find(
        (s) => s.surface.type === "mastering" && s.surface.layout === "split",
      ) ?? null,
    [surfaces],
  );
  /** The project's ARRANGEMENT, if it declares one: a `split` surface of type `timeline`, false for a frame or two on open. */
  const timelineSurface = useMemo(
    () =>
      surfaces.find(
        (s) => s.surface.type === "timeline" && s.surface.layout === "split",
      ) ?? null,
    [surfaces],
  );
  const hasTimeline = !!timelineSurface;
  /** The project's FRAME, if it declares one: the DECLARATION mounts it, not the document. */
  const viewportSurface = useMemo(
    () =>
      surfaces.find(
        (s) => s.surface.type === "viewport" && s.surface.layout === "floating",
      ) ?? null,
    [surfaces],
  );
  const hasViewport = !!viewportSurface;
  // The frame's WINDOW — where it sits and whether it is up, per browser rather than per song (floatingRect.ts).
  const [viewportFloat, setViewportFloat] = useState(() =>
    loadFloat(VIEWPORT_FLOAT_KEY),
  );
  const viewportOpen = hasViewport && viewportFloat.open;
  useEffect(
    () => setPictureShown(viewportOpen),
    [viewportOpen, setPictureShown],
  );
  const setViewportWindow = useCallback(
    (next: (cur: FloatState) => Partial<FloatState>) =>
      setViewportFloat((cur) => {
        const merged = { ...cur, ...next(cur) };
        saveFloat(VIEWPORT_FLOAT_KEY, merged);
        return merged;
      }),
    [],
  );
  // The song's picture — fetched ONCE here, since the timeline draws its lanes and the viewport composites them.
  const {
    doc: videoDoc,
    error: videoError,
    settled: videoSettled,
    refresh: refreshVideoDoc,
  } = useVideoDoc(reloadKey);
  const videoTracks = videoDoc?.videoTracks ?? EMPTY_VIDEO_TRACKS;
  // When each lane is showing a frame, so a picture cable knows to ripple — memoised, being a subscription's input (videoSpans.ts).
  const videoLaneSpans = useMemo(() => videoSpans(videoDoc), [videoDoc]);
  // Each picture clip ref → the media file it names; flattened here because only the COMPILER knows it.
  const videoSources = useMemo(() => {
    const out: Record<string, string> = {};
    for (const t of videoTracks) for (const c of t.clips) out[c.id] = c.src;
    return out;
  }, [videoTracks]);

  // Read by `onLaneToggle`, which must not re-bind every time the picture doc is refetched.
  const videoTracksRef = useLatest(videoTracks);

  // Commit a finished picture drag — hooks/useVideoEdits.ts, shared with the surface a second device draws.
  const applyVideoEdit = useVideoEdits(
    ws?.activeProject ?? ".",
    bumpReload,
    setStatus,
  );
  /** The project's DESK, if it declares one: a `split` surface of type `turntables`, a pane in the column. */
  const turntablesSurface = useMemo(
    () =>
      surfaces.find(
        (s) => s.surface.type === "turntables" && s.surface.layout === "split",
      ) ?? null,
    [surfaces],
  );
  const hasTurntables = !!turntablesSurface;
  /** The panes a remote shows of this project, which this device cannot open (docs/external.md, "The exclusion"). */
  const remote = useRemoteHolds({
    timeline: timelineSurface?.id ?? null,
    turntables: turntablesSurface?.id ?? null,
    viewport: viewportSurface?.id ?? null,
  });

  const turntableDeck = useTurntableDeck({
    store,
    engineRef,
    engineReady,
    watchPluginParams,
    pluginParamsStore,
    engineUrl,
  });

  return {
    surfaces,
    masteringSurface,
    hasTimeline,
    hasViewport,
    viewportFloat,
    viewportOpen,
    setViewportWindow,
    videoDoc,
    videoError,
    videoSettled,
    refreshVideoDoc,
    videoTracks,
    videoLaneSpans,
    videoSources,
    videoTracksRef,
    applyVideoEdit,
    turntablesSurface,
    hasTurntables,
    remote,
    turntableDeck,
  };
}
