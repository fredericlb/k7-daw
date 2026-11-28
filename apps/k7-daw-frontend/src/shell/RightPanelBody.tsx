// RightPanelBody.tsx — what the one right panel holds, by id: settings, playlists, references and
// resources, tasks, history and tags, export and the logs. Two of them share a panel, with a
// segment between the two bodies.

import type { EngineStore } from "@studio/engine-browser/store";
import { beatsToPosition, parsePosition } from "@studio/k7-wasm/timecode";
import type { ReferenceTrack } from "@studio/k7-wasm/types";
import { Choice } from "@studio/ui/choice";
import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import { HistoryPanel } from "../components/HistoryPanel";
import { LiveLogsPanel } from "../components/LiveLogsPanel";
import { PlaylistsPanel } from "../components/PlaylistsPanel";
import { ReferencesPanel } from "../components/ReferencesPanel";
import { ResourcesPanel } from "../components/ResourcesPanel";
import { SettingsPanel } from "../components/SettingsPanel";
import { SharePanel } from "../components/SharePanel";
import { TagsPanel } from "../components/TagsPanel";
import { TasksPanel } from "../components/TasksPanel";
import type { GitTransport } from "../git/gitApi";
import type { GitHandle } from "../git/useGitState";
import type { HistoryMark } from "../historyMarks";
import type { useEngineLink } from "../hooks/useEngineLink";
import type { useLogs } from "../hooks/useLogs";
import type { useProjectDoc } from "../hooks/useProjectDoc";
import type { Share } from "../hooks/useShare";
import { PaneBoundary } from "../PaneBoundary";
import { m } from "../paraglide/messages.js";
import type { Setter } from "../state/overlaySlice";
import type { RightPanelId } from "../ui/commands/context";
import { GitShareRows } from "./HeaderGit";
import { PANEL_DEFS, type RightPanel } from "./panels";
import type { useCommandRunner } from "./useCommandRunner";
import type { useProjectReads } from "./useProjectReads";
import type { useProjectSurfaces } from "./useProjectSurfaces";
import type { useShellMenus } from "./useShellMenus";

interface RightPanelBodyDeps {
  describeStep: ReturnType<typeof useShellMenus>["describeStep"];
  engineRef: ReturnType<typeof useEngineLink>["engineRef"];
  gitHandle: GitHandle;
  gitTransport: GitTransport | null;
  gitWorkspace: string;
  locked: boolean;
  logs: ReturnType<typeof useLogs>["logs"];
  paneError: (name: string, e: Error) => void;
  placedSentences: string[];
  projectDoc: ReturnType<typeof useProjectDoc>["doc"];
  recInfo: ReturnType<typeof useProjectDoc>["recInfo"];
  reference: ReferenceTrack | null;
  referenceSounding: boolean;
  referenceToggle: RefObject<(() => void) | null>;
  reloadKey: number;
  rollback: (redo: boolean, steps: number) => Promise<void>;
  runCommand: ReturnType<typeof useCommandRunner>["runCommand"];
  seek: (seconds: number) => void;
  setHistoryMark: Setter<HistoryMark | null>;
  setReference: Dispatch<SetStateAction<ReferenceTrack | null>>;
  setReferenceSlot: Dispatch<SetStateAction<HTMLElement | null>>;
  setRightPanel: Setter<RightPanelId | null>;
  settingsTab: "editor" | "io" | "project";
  share: Share;
  shownId: RightPanel | null;
  store: EngineStore;
  videoDoc: ReturnType<typeof useProjectSurfaces>["videoDoc"];
  vimMode: boolean;
  ws: ReturnType<typeof useProjectReads>["ws"];
}

export function RightPanelBody(d: RightPanelBodyDeps) {
  const {
    describeStep,
    engineRef,
    gitHandle,
    gitTransport,
    gitWorkspace,
    locked,
    logs,
    paneError,
    placedSentences,
    projectDoc,
    recInfo,
    reference,
    referenceSounding,
    referenceToggle,
    reloadKey,
    rollback,
    runCommand,
    seek,
    setHistoryMark,
    setReference,
    setReferenceSlot,
    setRightPanel,
    settingsTab,
    share,
    shownId,
    store,
    videoDoc,
    vimMode,
    ws,
  } = d;
  // Resources and References, Tasks and History: one panel each, with a segment between the two bodies.
  const segment = (
    id: "resources" | "references" | "tasks" | "history" | "tags",
  ): ReactNode => {
    const pair =
      id === "resources" || id === "references"
        ? (["resources", "references"] as const)
        : (["tasks", "history", "tags"] as const);
    const label = (p: string) =>
      m[`shell.segment.${p}` as "shell.segment.resources"]();
    return (
      <Choice
        label={PANEL_DEFS[id].title()}
        value={id}
        onValueChange={(v) => setRightPanel(v)}
        options={pair.map((p) => ({ value: p, label: label(p) }))}
        className="mb-2"
      />
    );
  };
  const panelBody = (id: RightPanel): ReactNode => {
    switch (id) {
      case "settings":
        return (
          <SettingsPanel
            tab={settingsTab}
            engine={engineRef.current ?? null}
            vimMode={vimMode}
            onRun={runCommand}
          />
        );
      case "playlists":
        return <PlaylistsPanel vimMode={vimMode} onRun={runCommand} />;
      case "references":
        return (
          <>
            {segment("references")}
            <PaneBoundary
              name="references"
              resetKey={reloadKey}
              onError={paneError}
            >
              <ReferencesPanel
                playing={reference?.path ?? null}
                sounding={referenceSounding}
                onPlay={setReference}
                onToggle={() => referenceToggle.current?.()}
                playerSlot={setReferenceSlot}
              />
            </PaneBoundary>
          </>
        );
      case "resources":
        return (
          <>
            {segment("resources")}
            <PaneBoundary
              name="resources"
              resetKey={reloadKey}
              onError={paneError}
            >
              <ResourcesPanel reloadKey={reloadKey} />
            </PaneBoundary>
          </>
        );
      case "tasks":
        return (
          <>
            {segment("tasks")}
            <PaneBoundary name="tasks" resetKey={reloadKey} onError={paneError}>
              <TasksPanel
                project={locked ? null : (ws?.activeProject ?? null)}
                timecode={() =>
                  beatsToPosition(
                    (store.getSnapshot().playhead * recInfo.tempo) / 60,
                    projectDoc?.timeSigNumerator ?? 4,
                    projectDoc?.timeSigDenominator ?? 4,
                  )
                }
                onSeek={(tc) =>
                  seek(
                    (parsePosition(
                      tc,
                      projectDoc?.timeSigNumerator ?? 4,
                      projectDoc?.timeSigDenominator ?? 4,
                    ) *
                      60) /
                      recInfo.tempo,
                  )
                }
                onRun={runCommand}
              />
            </PaneBoundary>
          </>
        );
      case "tags":
        return (
          <>
            {segment("tags")}
            <PaneBoundary name="tags" resetKey={reloadKey} onError={paneError}>
              <TagsPanel
                project={locked ? null : (ws?.activeProject ?? null)}
                onRun={runCommand}
              />
            </PaneBoundary>
          </>
        );
      case "history":
        return (
          <>
            {segment("history")}
            <PaneBoundary
              name="history"
              resetKey={reloadKey}
              onError={paneError}
            >
              <HistoryPanel
                describe={describeStep}
                git={gitHandle.state}
                gitTransport={gitTransport}
                onMark={setHistoryMark}
                onRollback={rollback}
              />
            </PaneBoundary>
          </>
        );
      case "export":
        return (
          <SharePanel
            busy={share.busy}
            host={share.host}
            last={share.last}
            onReveal={() => void share.reveal()}
            onShare={() => void share.shareLast()}
            hasPicture={!!videoDoc}
            timelines={(projectDoc?.timelines ?? []).map((t) => t.id)}
            onRun={(c) => void runCommand(c)}
            sync={
              gitWorkspace ? (
                <GitShareRows
                  git={gitHandle}
                  transport={gitTransport}
                  workspace={gitWorkspace}
                />
              ) : undefined
            }
          />
        );
      case "logs":
        return (
          <PaneBoundary name="logs" resetKey={reloadKey} onError={paneError}>
            <LiveLogsPanel
              store={logs}
              warnings={placedSentences}
              onClear={() => void runCommand("ui logs clear")}
            />
          </PaneBoundary>
        );
    }
  };
  const rightBody = shownId ? panelBody(shownId) : null;
  return rightBody;
}
