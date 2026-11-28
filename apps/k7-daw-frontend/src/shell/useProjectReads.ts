// useProjectReads.ts — what the file service says of the project and its workspace, and how far the engine
// is in loading it. Every read is numbered as it starts and a slower, older answer is dropped, so
// set through `askProject`/`askWs`, never directly.

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { latestAnswer } from "../latestAnswer";
import { setLcdSoundsProject } from "../lcdSounds";
import type {
  EngineLoadPhase,
  EngineScanState,
  EngineSyncState,
  ProjectInfo,
  WorkspaceInfo,
} from "../types";

export function useProjectReads() {
  const [project, setProject] = useState<ProjectInfo | null>(null);
  const [ws, setWs] = useState<WorkspaceInfo | null>(null);
  // Every read of either is numbered as it starts; a slower, older answer is dropped (latestAnswer.ts).
  const askProject = useMemo(() => latestAnswer(setProject), []);
  const askWs = useMemo(() => latestAnswer(setWs), []);
  // A screen's `lcd.sound` resolves `@project/…` against the open project, told before any screen's effect draws.
  const lcdProject = ws?.activeProject ?? null;
  useLayoutEffect(() => setLcdSoundsProject(lcdProject), [lcdProject]);
  const [engineSync, setEngineSync] = useState<EngineSyncState | null>(null);
  // Copying, applying, warming: the engine does not hold a playable project yet, whatever its socket says; undefined until the first answer.
  const [engineLoad, setEngineLoad] = useState<
    EngineLoadPhase | null | undefined
  >(undefined);
  // The engine's plugin scan this load waits for, or the one it went on without (apps/k7-daw-backend/docs/file-engine.md).
  const [engineScan, setEngineScan] = useState<EngineScanState | null>(null);

  // The song's own name in the tab, over the folder `appMain` named it from (docs/tabs.md).
  const tabName = project?.name;
  useEffect(() => {
    if (tabName) document.title = tabName;
  }, [tabName]);
  return {
    project,
    ws,
    askProject,
    askWs,
    engineSync,
    setEngineSync,
    engineLoad,
    setEngineLoad,
    engineScan,
    setEngineScan,
  };
}
