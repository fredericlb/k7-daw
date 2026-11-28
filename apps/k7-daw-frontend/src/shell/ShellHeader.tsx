// ShellHeader.tsx — the project header over the page: the engine's state, the problem count, the git
// controls, the Mixer button, the view capsule and the rail's chevron. It holds no state of its
// own: what the engine and the project are doing is said as toasts.

import type { Dispatch, ReactElement, SetStateAction } from "react";
import { BenchSaveButton } from "../components/BenchSaveButton";
import type { GitHandle } from "../git/useGitState";
import type { useEngineLink } from "../hooks/useEngineLink";
import type { StatusLineStore } from "../statusLine";
import type { RankedEngine } from "../types";
import type { ShellLayout } from "../useIsMobile";
import { HeaderGit, unsavedCount } from "./HeaderGit";
import { type HeaderPanel, ProjectHeader } from "./ProjectHeader";
import type { useCommandRunner } from "./useCommandRunner";

interface ShellHeaderDeps {
  connected: ReturnType<typeof useEngineLink>["connected"];
  engine: RankedEngine | undefined;
  gitHandle: GitHandle;
  gitWorkspace: string;
  headerPanels: HeaderPanel[];
  isMobile: boolean;
  layoutKind: ShellLayout;
  lockedSay: () => string;
  merging: boolean;
  portrait: boolean;
  problemCount: number;
  railOpen: boolean;
  runCommand: ReturnType<typeof useCommandRunner>["runCommand"];
  setRailOpen: Dispatch<SetStateAction<boolean>>;
  statusStore: StatusLineStore;
  summonBar: () => void;
  viewCapsule: ReactElement | null;
}

export function ShellHeader(d: ShellHeaderDeps) {
  const {
    connected,
    engine,
    gitHandle,
    gitWorkspace,
    headerPanels,
    isMobile,
    layoutKind,
    lockedSay,
    merging,
    portrait,
    problemCount,
    railOpen,
    runCommand,
    setRailOpen,
    statusStore,
    summonBar,
    viewCapsule,
  } = d;
  const header = (
    <ProjectHeader
      layout={layoutKind}
      statusStore={statusStore}
      engine={engine ? (connected ? "up" : "down") : "none"}
      problems={problemCount}
      extra={<BenchSaveButton size="icon" runCommand={runCommand} />}
      git={
        gitWorkspace ? (
          <HeaderGit
            git={gitHandle}
            workspace={gitWorkspace}
            phone={isMobile}
          />
        ) : null
      }
      panels={headerPanels.filter((p) => p.id === "mixer")}
      views={viewCapsule}
      onCommandBar={isMobile || portrait ? undefined : summonBar}
      rail={
        isMobile
          ? undefined
          : {
              open: railOpen,
              onToggle: () => setRailOpen((o) => !o),
              unsaved: gitWorkspace ? unsavedCount(gitHandle) : 0,
            }
      }
      lockBanner={merging ? lockedSay() : null}
    />
  );

  return header;
}
