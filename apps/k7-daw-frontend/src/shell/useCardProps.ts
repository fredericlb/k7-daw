// useCardProps.ts — what a module card is drawn with, on every host: the cards alone, a whole
// graph's lanes, and a card with the live engine behind it. Memoised as three layers, since the
// chains pane compares each prop: a value rebuilt per render re-draws every card.

import type { EngineInputDevice } from "@studio/engine-browser";
import type { PluginParamsStore } from "@studio/engine-browser/params";
import type { LaneSpan } from "@studio/ui-chains/cables";
import type { TrackControlValues } from "@studio/ui-chains/graph";
import type { LaneNotes } from "@studio/ui-chains/noteLoad";
import type {
  AssetStep,
  NodeEngines,
  TapAction,
} from "@studio/ui-chains-react";
import { useMemo } from "react";
import type { WebProject, WebVideoProject } from "../types";

interface UseCardPropsDeps {
  browseAssets: (
    module: string,
    param: string,
    x: number,
    y: number,
    family?: string,
    step?: AssetStep,
  ) => void;
  bypassModule: (module: string) => Promise<void>;
  cameras: string[];
  editTap: (module: string, a: TapAction) => void;
  inputDevices: EngineInputDevice[];
  locked: boolean;
  midiDevices: string[];
  nodeWarnings: { [x: string]: string };
  noteLanes: Record<string, LaneNotes>;
  offlineParams: Record<string, Record<string, number>> | undefined;
  onLaneToggle: (
    id: string,
    control: "mute" | "solo" | "arm" | "highlight",
  ) => void;
  onProjectField: (field: string, value: string) => undefined;
  onShaderParam: (module: string, name: string, value: number) => void;
  onTrackSet: (
    id: string,
    control: "pan" | "volume",
    value: number,
    live?: boolean,
  ) => void;
  openPresets: (
    node: string,
    x: number,
    y: number,
    engines?: NodeEngines,
  ) => void;
  openProblems: () => void;
  organizeKey: number;
  pluginParamsStore: PluginParamsStore;
  presetNames: { [k: string]: string };
  previewNote: (track: string, key: number, vel: number) => void | undefined;
  projectDoc: WebProject | null;
  requestPluginParams: (id: string) => void;
  runAlternative: (module: string, name: string | null) => undefined;
  runEngine: (module: string, name: string) => undefined;
  setPluginParam: (id: string, name: string, value: number) => void;
  stepPreset: (node: string, step: -1 | 1) => void;
  trackControls: Record<string, TrackControlValues>;
  trackOrder: string[];
  videoDoc: WebVideoProject | null;
  videoLaneSpans: Record<string, LaneSpan[]>;
  watchPluginParams: (id: string, on: boolean) => void;
  watchWaveform: (id: string, side: "input" | "output", on: boolean) => void;
}

export function useCardProps(d: UseCardPropsDeps) {
  const {
    browseAssets,
    bypassModule,
    cameras,
    editTap,
    inputDevices,
    locked,
    midiDevices,
    nodeWarnings,
    noteLanes,
    offlineParams,
    onLaneToggle,
    onProjectField,
    onShaderParam,
    onTrackSet,
    openPresets,
    openProblems,
    organizeKey,
    pluginParamsStore,
    presetNames,
    previewNote,
    projectDoc,
    requestPluginParams,
    runAlternative,
    runEngine,
    setPluginParam,
    stepPreset,
    trackControls,
    trackOrder,
    videoDoc,
    videoLaneSpans,
    watchPluginParams,
    watchWaveform,
  } = d;
  // What every module card is drawn with, whichever host holds it — the chains page, the bottom panel, a lane's or a tap's cards.
  const cardProps = useMemo(
    () => ({
      onPreviewNote: previewNote,
      cameras,
      inputDevices,
      midiDevices,
      trackOrder,
      project: projectDoc,
      onBypassModule: (mod: string) => void bypassModule(mod),
      onProjectField,
      onAlternative: runAlternative,
      onAssetBrowse: browseAssets,
      onTapEdit: editTap,
      onWatchWaveform: watchWaveform,
      engineWarnings: nodeWarnings,
      onProblems: openProblems,
      pluginParamsStore,
      setPluginParam,
      moduleParams: offlineParams,
      // A locked shell writes nothing, so its shader knobs draw read-only.
      onShaderParam: locked ? undefined : onShaderParam,
      trackControls,
    }),
    [
      previewNote,
      cameras,
      inputDevices,
      midiDevices,
      trackOrder,
      projectDoc,
      bypassModule,
      onProjectField,
      runAlternative,
      browseAssets,
      editTap,
      watchWaveform,
      nodeWarnings,
      openProblems,
      pluginParamsStore,
      setPluginParam,
      offlineParams,
      locked,
      onShaderParam,
      trackControls,
    ],
  );
  // …plus what a WHOLE graph draws: its lanes' spans and notes, the picture's viewport, the lane buttons.
  const graphHostProps = useMemo(
    () => ({
      ...cardProps,
      organizeKey,
      videoSpans: videoLaneSpans,
      noteLanes,
      viewport: videoDoc?.viewport,
      onTrackToggle: onLaneToggle,
      onTrackSet,
    }),
    [
      cardProps,
      organizeKey,
      videoLaneSpans,
      noteLanes,
      videoDoc?.viewport,
      onLaneToggle,
      onTrackSet,
    ],
  );
  // …or what a card needs of the LIVE engine: its plugin's params, its engine and its presets.
  const liveCardProps = useMemo(
    () => ({
      ...cardProps,
      requestPluginParams,
      watchPluginParams,
      onEngine: runEngine,
      onPresets: openPresets,
      onPresetStep: stepPreset,
      presetNames,
    }),
    [
      cardProps,
      requestPluginParams,
      watchPluginParams,
      runEngine,
      openPresets,
      stepPreset,
      presetNames,
    ],
  );
  return { graphHostProps, liveCardProps };
}
