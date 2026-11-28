// useRailPanels.ts — the one right panel on screen and every button that stands for it: the header's
// Mixer, the rail's panels and pane switcher, and the lane and graph views. One right panel at a
// time, whichever of the two states opened it; the dock is not one of them.

import {
  AudioLines,
  Columns3,
  Disc3,
  FileCode,
  Image,
  Maximize,
  Network,
  Rows3,
  Spline,
  Workflow,
} from "@studio/ui/icons";
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
} from "react";
import type { EditorDockState } from "../hooks/useEditorDock";
import type { useLogs } from "../hooks/useLogs";
import type { Share } from "../hooks/useShare";
import { flipMetronome } from "../metronomeToggle";
import { m } from "../paraglide/messages.js";
import type { Setter } from "../state/overlaySlice";
import type { PaneCommands } from "../state/paneCommands";
import type { RightPanelId } from "../ui/commands/context";
import type { RailView } from "./PanelRail";
import type { HeaderPane, HeaderPanel } from "./ProjectHeader";
import { PANEL_DEFS, type PanelId, shownPanel, TOOLBAR_PANELS } from "./panels";
import type { useCommandRunner } from "./useCommandRunner";
import type { useProjectSession } from "./useProjectSession";
import type { useProjectSurfaces } from "./useProjectSurfaces";
import type { useSongDoc } from "./useSongDoc";

interface UseRailPanelsDeps {
  automationShown: boolean;
  dock: EditorDockState;
  graphCmds: Partial<PaneCommands>;
  graphView: { fit: () => void } | null;
  hasTimeline: ReturnType<typeof useProjectSurfaces>["hasTimeline"];
  hasTurntables: ReturnType<typeof useProjectSurfaces>["hasTurntables"];
  hasViewport: ReturnType<typeof useProjectSurfaces>["hasViewport"];
  lanesExpanded: boolean;
  logProblems: ReturnType<typeof useLogs>["logProblems"];
  masteringSurface: ReturnType<typeof useProjectSurfaces>["masteringSurface"];
  metronomeOn: ReturnType<typeof useSongDoc>["metronomeOn"];
  mixerStrips: ReturnType<typeof useSongDoc>["mixerStrips"];
  openProblems: () => void;
  optMetronome: ReturnType<typeof useSongDoc>["optMetronome"];
  placed: ReturnType<typeof useSongDoc>["placed"];
  projectErrors: ReturnType<typeof useProjectSession>["projectErrors"];
  remote: ReturnType<typeof useProjectSurfaces>["remote"];
  rightPanel: RightPanelId | null;
  runCommand: ReturnType<typeof useCommandRunner>["runCommand"];
  setOptMetronome: ReturnType<typeof useSongDoc>["setOptMetronome"];
  setRightPanel: Setter<RightPanelId | null>;
  setSidePanel: Dispatch<SetStateAction<"logs" | null>>;
  share: Share;
  sidePanel: "logs" | null;
  stackView: boolean;
  viewportOpen: ReturnType<typeof useProjectSurfaces>["viewportOpen"];
}

export function useRailPanels(d: UseRailPanelsDeps) {
  const {
    automationShown,
    dock,
    graphCmds,
    graphView,
    hasTimeline,
    hasTurntables,
    hasViewport,
    lanesExpanded,
    logProblems,
    masteringSurface,
    metronomeOn,
    mixerStrips,
    openProblems,
    optMetronome,
    placed,
    projectErrors,
    remote,
    rightPanel,
    runCommand,
    setOptMetronome,
    setRightPanel,
    setSidePanel,
    share,
    sidePanel,
    stackView,
    viewportOpen,
  } = d;
  // The one panel on screen, and the buttons that stand for it (shell/panels.tsx).
  const shownId = shownPanel(sidePanel, rightPanel);
  const pressedButton = shownId ? PANEL_DEFS[shownId].button : null;
  const closeAnyPanel = useCallback(() => {
    setSidePanel(null);
    setRightPanel(null);
  }, [setRightPanel]);
  // One RIGHT panel at a time, whichever of the two states opened it; the dock is not one of them.
  useEffect(() => {
    if (rightPanel) setSidePanel(null);
  }, [rightPanel]);
  useEffect(() => {
    if (sidePanel) setRightPanel(null);
  }, [sidePanel, setRightPanel]);
  const PANEL_LINE: Partial<Record<PanelId, string>> = {
    resources: "ui resources",
    playlists: "ui playlists",
    mixer: "ui mixer",
    events: "ui panel event",
    logs: "ui panel logs",
    tasks: "ui tasks",
    export: "ui share",
  };
  // A mastering surface keeps the Mixer reachable: its Master section is the only way in.
  const mixerDead =
    mixerStrips.length === 0 &&
    !masteringSurface &&
    !(dock.open && dock.occupant === "mixer");
  const pressPanel = (id: PanelId) => {
    // The Mixer button is the dock's: it switches it, or closes it when the Mixer is up; a right panel stays.
    if (id === "events" || id === "mixer")
      return void runCommand(PANEL_LINE[id] ?? "");
    if (pressedButton === id) return closeAnyPanel();
    const line = PANEL_LINE[id];
    if (line) void runCommand(line);
  };
  const problemCount = projectErrors + placed.count + logProblems;
  const headerPanels: HeaderPanel[] = TOOLBAR_PANELS.map((id) => ({
    id,
    badge: id === "logs" ? problemCount : undefined,
    pressed:
      id === "mixer"
        ? dock.open && dock.occupant === "mixer"
        : pressedButton === id,
    disabled: (id === "mixer" && mixerDead) || (id === "export" && share.busy),
    title:
      id === "mixer" && mixerDead
        ? m["footer.mixNone"]()
        : id === "export" && share.busy
          ? m["shell.exportBusy"]()
          : undefined,
    // With problems reported, Logs opens on them.
    onPress: () =>
      id === "logs" && problemCount > 0 && pressedButton !== "logs"
        ? openProblems()
        : pressPanel(id),
  }));
  const switcherPanes: HeaderPane[] = [
    ...(hasTimeline
      ? [
          {
            id: "timeline",
            label: m["shell.pane.arrangement"](),
            icon: AudioLines,
            shortcut: "2",
            blocked: remote.reasonOf("timeline"),
          },
        ]
      : []),
    ...(hasTurntables
      ? [
          {
            id: "turntables",
            label: m["shell.pane.turntables"](),
            icon: Disc3,
            shortcut: "4",
            blocked: remote.reasonOf("turntables"),
          },
        ]
      : []),
    {
      id: "chains",
      label: m["shell.pane.graph"](),
      icon: Workflow,
      shortcut: "3",
    },
    {
      id: "editor",
      label: m["shell.pane.source"](),
      icon: FileCode,
      shortcut: "1",
    },
  ];
  const metronomeIsOn = optMetronome ?? metronomeOn;
  const toggleMetronome = () =>
    void flipMetronome(metronomeIsOn, setOptMetronome, runCommand);
  const laneViewsOf = (): RailView[] => [
    {
      id: "lanes",
      label: m["shell.lane.lanesShort"](),
      icon: Rows3,
      on: lanesExpanded,
      onPress: () => void runCommand("ui lanes"),
    },
    {
      id: "auto",
      label: m["shell.lane.automationShort"](),
      icon: Spline,
      on: automationShown,
      onPress: () => void runCommand("ui automation"),
    },
    ...(hasViewport
      ? [
          {
            id: "picture",
            label: m["shell.lane.picture"](),
            icon: Image,
            on: viewportOpen,
            onPress: () => void runCommand("ui viewport"),
          },
        ]
      : []),
  ];
  // The bar's capsule follows the pane: the lane views on the arrangement, the graph's on the Graph, none elsewhere.
  const graphViewsOf = (): RailView[] =>
    !graphView
      ? []
      : [
          {
            id: "fit",
            label: m["graph.zoomFit"](),
            icon: Maximize,
            on: false,
            action: true,
            onPress: graphView.fit,
          },
          ...(graphCmds.organize
            ? [
                {
                  id: "organize",
                  label: m["graph.autoLayout"](),
                  icon: Network,
                  on: false,
                  action: true,
                  onPress: graphCmds.organize,
                },
              ]
            : []),
          ...(graphCmds.stack
            ? [
                {
                  id: "stack",
                  label: m["graph.stack"](),
                  icon: Columns3,
                  on: stackView,
                  onPress: graphCmds.stack,
                },
              ]
            : []),
        ];

  return {
    shownId,
    closeAnyPanel,
    problemCount,
    headerPanels,
    switcherPanes,
    metronomeIsOn,
    toggleMetronome,
    laneViewsOf,
    graphViewsOf,
  };
}
