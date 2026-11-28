// useProjectSession.ts — the project this tab is on once it is open: opening another one, importing, and following
// what happened under us (another tab, the CLI, a take). A switch clears the plugin values: a
// same-named module of the next project is another plugin.

import type { PluginParamsStore } from "@studio/engine-browser/params";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
} from "react";
import { api } from "../api";
import type { SetStatus } from "../hooks/useLogs";
import {
  useActiveProjectFollow,
  useProjectErrors,
  useWarmWaveforms,
} from "../hooks/usePolls";
import { useProjectImport } from "../hooks/useProjectDialogs";
import { m } from "../paraglide/messages.js";
import { usePopin } from "../popins";
import { setServiceProcesses } from "../processes";
import type { Pane } from "../routes";
import type {
  EngineLoadPhase,
  EngineScanState,
  EngineSyncState,
  ProjectInfo,
  WorkspaceInfo,
} from "../types";

interface UseProjectSessionDeps {
  askProject: () => (v: SetStateAction<ProjectInfo | null>) => void;
  askWs: () => (v: SetStateAction<WorkspaceInfo | null>) => void;
  audioKey: number;
  awaitingTake: boolean;
  bumpReload: () => void;
  engineLoad: EngineLoadPhase | null | undefined;
  engineReady: boolean;
  lastActive: RefObject<string | null>;
  playing: boolean;
  pluginParamsStore: PluginParamsStore;
  reloadKey: number;
  setAwaitingTake: Dispatch<SetStateAction<boolean>>;
  setEngineLoad: Dispatch<SetStateAction<EngineLoadPhase | null | undefined>>;
  setEngineScan: Dispatch<SetStateAction<EngineScanState | null>>;
  setEngineSync: Dispatch<SetStateAction<EngineSyncState | null>>;
  setFull: Dispatch<SetStateAction<Pane | null>>;
  setStatus: SetStatus;
}

export function useProjectSession(d: UseProjectSessionDeps) {
  const {
    askProject,
    askWs,
    audioKey,
    awaitingTake,
    bumpReload,
    engineLoad,
    engineReady,
    lastActive,
    playing,
    pluginParamsStore,
    reloadKey,
    setAwaitingTake,
    setEngineLoad,
    setEngineScan,
    setEngineSync,
    setFull,
    setStatus,
  } = d;
  // Background polls: the project errors, the waveform prewarm.
  const { projectErrors, diagnostics, formatTooNew } =
    useProjectErrors(reloadKey);
  const warm = useWarmWaveforms(audioKey, playing);

  const openProject = useCallback(
    async (path: string) => {
      try {
        const showWs = askWs();
        const w = await api.open(path);
        showWs(w);
        setEngineLoad(w.engineLoad ?? null);
        lastActive.current = w.activeProject;
        pluginParamsStore.clear();
        void api
          .project()
          .then(askProject())
          .catch(() => {});
        bumpReload();
        setStatus(m["status.opened"]({ path: path === "." ? w.root : path }));
        setFull(null);
        // The layout the project that was open had — the doc effect above corrects it a moment later.
      } catch (e) {
        setStatus(
          m["status.openFailed"]({ message: (e as Error).message }),
          "error",
        );
      }
    },
    [bumpReload, pluginParamsStore, askWs, askProject],
  );

  // The import and delete dialogs register Escape here too, or the key that dismissed one would also close the graph slot behind it.
  const imp = useProjectImport({ openProject, onStatus: setStatus });
  usePopin(!!imp.importPath && !imp.importing, imp.cancelImport);

  // Follow what happened under us: a project switch (another tab, the CLI), and a TAKE.
  useActiveProjectFollow({
    lastActiveRef: lastActive,
    awaitingTake,
    // Fast only with an engine up: with none the file service reports a wait that only a binding ends.
    loading: engineReady && engineLoad !== null,
    /** A recording landed: `setWs` carries the clip's name and the reload puts it on its lane — neither happened on its own. */
    onTake: (w) => {
      setAwaitingTake(false);
      askWs()(w);
      bumpReload();
    },
    onSync: setEngineSync,
    onLoad: setEngineLoad,
    onProcesses: setServiceProcesses,
    onScan: (s) => {
      // Said once, where errors are: a scan given up on leaves its unscanned plugins drawn missing.
      if (s?.stalled) setStatus(m["pluginScan.stalled"](), "error");
      setEngineScan(s);
    },
    onSwitch: (w) => {
      askWs()(w);
      // Another project's plugin values would show under a same-named module until a watch frame lands.
      pluginParamsStore.clear();
      void api
        .project()
        .then(askProject())
        .catch(() => {});
      bumpReload();
    },
  });

  return { projectErrors, diagnostics, formatTooNew, warm, openProject, imp };
}
