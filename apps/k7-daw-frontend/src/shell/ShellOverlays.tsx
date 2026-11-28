// ShellOverlays.tsx — every popin, dialog and menu the shell draws OVER its panes: the
// right-click menu, the pickers, the tap-chain and curve editors, the help page, the commands
// page, the assembly builder, the dialogs. What is open is the shell store's overlay slice.

import type { EngineClient } from "@studio/engine-browser";
import { Toaster } from "@studio/project-shell/toast";
import { Button } from "@studio/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@studio/ui/dialog";
import {
  type ComponentProps,
  lazy,
  type ReactNode,
  type RefObject,
  Suspense,
} from "react";
import { AskHostK7 } from "../AskHostK7";
import { api, moduleStore } from "../api";
import type { CommandPrefs } from "../commandPrefs";
import { AssetPicker } from "../components/AssetPicker";
import { CommandsSettings } from "../components/CommandsSettings";
import { ContextMenu } from "../components/ContextMenu";
import { CurveEditor } from "../components/CurveEditor";
import { EngineMissingDialog } from "../components/EngineMissingDialog";
import {
  EngineSyncFailedDialog,
  syncRunning,
} from "../components/EngineSyncFailedDialog";
import { HelpPage } from "../components/HelpPage";
import { ImportDialog } from "../components/ImportDialog";
import { ModulePicker } from "../components/ModulePicker";
import { TapChainEditor } from "../components/TapChainEditor";
import { TrackModulesPane } from "../components/TrackModulesPane";
import type { MenuItem } from "../contextMenu";
import type { GitTransport } from "../git/gitApi";
import { GitScreensHost } from "../git/gitScreens";
import { useGraphAt } from "../hooks/useGraphAt";
import type { useProjectImport } from "../hooks/useProjectDialogs";
import { isLibraryPath } from "../libraryTree";
import { BuilderWords } from "../moduleBuilderLabels";
import type { PaneBoundary } from "../PaneBoundary";
import { PairRequestsPrompt } from "../pairing/PairRequestsPrompt";
import { m } from "../paraglide/messages.js";
import {
  useReloadKey,
  useShell,
  useShellStore,
  useVerbs,
} from "../state/shellStore";
import type { EngineSyncState, WebProject } from "../types";
import { useIsMobile } from "../useIsMobile";
import { OverlayGuard } from "./OverlayGuard";
import type { useGraphActions } from "./useGraphActions";

// The assembly builder carries an editor and a language of its own: loaded when opened, not with the shell.
const AssemblyBuilder = lazy(() =>
  import("@studio/ui-module-builder/assembly").then((mod) => ({
    default: mod.AssemblyBuilder,
  })),
);

const TAP_CHAIN_INPUT = {
  id: "tap-chain-input",
  get label() {
    return m["tapChain.input"]();
  },
  get sub() {
    return m["tapChain.inputSub"]();
  },
};

type GraphActions = ReturnType<typeof useGraphActions>;

export function ShellOverlays({
  commandPrefs,
  pickMenuItem,
  setMenuHint,
  presetPicker,
  liveCardProps,
  baseModules,
  onModulePick,
  projectDoc,
  engineSync,
  imp,
  allCommands,
  saveCommandPrefs,
  vimMode,
  paneError,
  engineRef,
  connected,
  gitTransport,
}: {
  commandPrefs: CommandPrefs;
  pickMenuItem: (item: MenuItem) => void;
  setMenuHint: ComponentProps<typeof ContextMenu>["onHint"];
  presetPicker: ReactNode;
  /** What a module card is drawn with, live — the tap chain's cards are the graph's own. */
  liveCardProps: Omit<
    ComponentProps<typeof TrackModulesPane>,
    "trackId" | "nodes" | "lead"
  >;
  baseModules: GraphActions["baseModules"];
  onModulePick: GraphActions["onModulePick"];
  projectDoc: WebProject | null;
  engineSync: EngineSyncState | null;
  imp: ReturnType<typeof useProjectImport>;
  allCommands: ComponentProps<typeof CommandsSettings>["commands"];
  saveCommandPrefs: (next: CommandPrefs) => void;
  vimMode: boolean;
  paneError: ComponentProps<typeof PaneBoundary>["onError"];
  engineRef: RefObject<EngineClient | undefined>;
  connected: boolean;
  /** The Conflict screen opens over every page through this transport. */
  gitTransport: GitTransport | null;
}) {
  const phone = useIsMobile();
  // What is open over the panes, read here rather than handed down (state/overlaySlice.ts).
  const menu = useShell((s) => s.menu);
  const tapChain = useShell((s) => s.tapChain);
  const modulePicker = useShell((s) => s.modulePicker);
  const curveEdit = useShell((s) => s.curveEdit);
  const assetPicker = useShell((s) => s.assetPicker);
  const commandsPage = useShell((s) => s.commandsPage);
  const assemblyBuilder = useShell((s) => s.assemblyBuilder);
  const assemblyUnlocked = useShell((s) => s.assemblyUnlocked);
  const undoConfirm = useShell((s) => s.undoConfirm);
  const frozen = useShell((s) => s.frozen);
  const showHelp = useShell((s) => s.showHelp);
  const reloadKey = useReloadKey();
  const { runCommand } = useVerbs();
  const {
    setMenu,
    setTapChain,
    setModulePicker,
    setCurveEdit,
    setAssetPicker,
    setCommandsPage,
    setAssemblyBuilder,
    setAssemblyUnlocked,
    setUndoConfirm,
    bumpReload,
    setShowHelp,
  } = useShellStore().getState();
  // The template's own graph is what the builder lists params from: an assembly folder IS a graph folder.
  const assemblyRead = useGraphAt(assemblyBuilder?.folder ?? null, reloadKey);
  const assemblyGraph = assemblyRead.error ? null : assemblyRead.graph;
  // What every overlay's boundary shares; each names itself and says how it is put away.
  const guarded = { resetKey: reloadKey, onError: paneError };
  return (
    <>
      {/* right-click context menu — opened by the timeline and the chains graph */}
      {menu && (
        <OverlayGuard
          {...guarded}
          name="context menu"
          onClose={() => setMenu(null)}
        >
          <ContextMenu
            items={menu.items}
            target={menu.target}
            // The icons and names this person chose, from `ui settings commands`.
            prefs={commandPrefs}
            x={menu.x}
            y={menu.y}
            onPick={pickMenuItem}
            // What the row under the pointer does, into the status line — stable, because the menu also calls it from an unmount cleanup.
            onHint={setMenuHint}
            onClose={() => setMenu(null)}
          />
        </OverlayGuard>
      )}

      {/* "which file?" — a module widget's library browser, the same popup as the `+`: both are a nested catalogue. */}
      <OverlayGuard {...guarded} name="preset picker">
        {presetPicker}
      </OverlayGuard>
      {tapChain && (
        <OverlayGuard
          {...guarded}
          name="tap chain editor"
          onClose={() => setTapChain(null)}
        >
          <TapChainEditor
            node={tapChain.node}
            tap={tapChain.tap}
            onAddModule={(x, y) =>
              setModulePicker({
                info: null,
                x,
                y,
                nameFor: (n) => n,
                onRef: (ref) =>
                  void runCommand(
                    `node tap chain add ${JSON.stringify(tapChain.node)} ${JSON.stringify(tapChain.tap)} ${ref}`,
                  ),
              })
            }
            renderCards={(nodes) => (
              <TrackModulesPane
                {...liveCardProps}
                trackId=""
                nodes={nodes}
                // The chain's start, as a node that says so and does nothing: the sound arrives from there.
                lead={TAP_CHAIN_INPUT}
              />
            )}
            onClose={() => setTapChain(null)}
          />
        </OverlayGuard>
      )}
      {curveEdit && (
        <OverlayGuard
          {...guarded}
          name="curve editor"
          onClose={() => setCurveEdit(null)}
        >
          <CurveEditor
            name={curveEdit.name}
            isNew={curveEdit.isNew}
            spec={curveEdit.spec}
            num={projectDoc?.timeSigNumerator ?? 4}
            den={projectDoc?.timeSigDenominator ?? 4}
            events={curveEdit.events}
            kind={curveEdit.kind}
            // An update writes the curve and nothing else; a new one is created, THEN bound — in that order.
            onSave={async (name, fields) => {
              const written = { ok: false };
              await runCommand(
                `curve set ${name} ${JSON.stringify(fields)}`,
                written,
              );
              const bind = curveEdit.bind;
              // Bound only once the curve EXISTS: a binding to a curve that was refused is dropped by the compile.
              if (bind && written.ok)
                await runCommand(
                  `node automate ${bind.node} ${bind.param} ${name}`,
                );
            }}
            onClose={() => setCurveEdit(null)}
          />
        </OverlayGuard>
      )}
      {assetPicker && (
        <OverlayGuard
          {...guarded}
          name="asset picker"
          onClose={() => setAssetPicker(null)}
        >
          <AssetPicker
            x={assetPicker.x}
            y={assetPicker.y}
            param={assetPicker.param}
            files={assetPicker.files}
            family={assetPicker.family}
            onPick={(file) => {
              const { module, param, commit } = assetPicker;
              setAssetPicker(null);
              if (commit) return void runCommand(commit(file));
              // A file-valued param is a param — `node param <node> model <file>`, all three QUOTED, with `none` left bare (docs/moduleBuilder.md).
              void runCommand(
                file
                  ? `node param "${module}" "${param}" "${file}"`
                  : `node param "${module}" "${param}" none`,
              );
            }}
            onClose={() => setAssetPicker(null)}
          />
        </OverlayGuard>
      )}

      {/* "which module?" — opened by the `+` on a graph arrow, before any command */}
      {modulePicker && (
        <OverlayGuard
          {...guarded}
          name="module picker"
          onClose={() => setModulePicker(null)}
        >
          <ModulePicker
            x={modulePicker.x}
            y={modulePicker.y}
            baseModules={baseModules}
            onPick={onModulePick}
            onClose={() => setModulePicker(null)}
          />
        </OverlayGuard>
      )}

      {/* The documentation at #help — a PAGE, not a popin, so the reference reads as one ctrl-F-able document. */}
      {showHelp && (
        <OverlayGuard
          {...guarded}
          name="help"
          onClose={() => setShowHelp(false)}
        >
          <div className="fixed inset-0 z-50 bg-ground">
            <HelpPage onBack={() => setShowHelp(false)} prefs={commandPrefs} />
          </div>
        </OverlayGuard>
      )}

      {/* The SCREEN surfaces were mounted here; they are panes in the column above now — apps/k7-daw-wasm/song/docs/surfaces.md. */}

      {/* The project's files did not all reach the engine's machine: fatal until reloaded (engineSync.md). */}
      <OverlayGuard {...guarded} name="engine sync">
        <EngineSyncFailedDialog
          sync={
            !frozen && engineSync && !syncRunning(engineSync)
              ? engineSync
              : null
          }
          onReload={async () => {
            await api.retryEngineSync();
          }}
        />
      </OverlayGuard>

      {/* "import this .dawproject?" — clicking one in the tree lands here */}
      <OverlayGuard {...guarded} name="import" onClose={imp.cancelImport}>
        <ImportDialog
          path={imp.importPath}
          busy={imp.importing}
          error={imp.importError}
          log={imp.importLog}
          onConfirm={() => void imp.confirmImport()}
          onOpen={() => void imp.openImported()}
          onCancel={imp.cancelImport}
        />
      </OverlayGuard>

      <OverlayGuard {...guarded} name="git">
        <GitScreensHost transport={gitTransport} />
      </OverlayGuard>
      {/* The command editor screen: the one full-screen slot, opened from Settings, Editor, Commands and shortcuts (docs/shell.md). */}
      {commandsPage && (
        <OverlayGuard
          {...guarded}
          name="commands page"
          onClose={() => setCommandsPage(false)}
        >
          <div className="absolute inset-0 z-40 bg-ground">
            <CommandsSettings
              // The whole catalogue, both halves: a page that arranged only one would order a menu it does not draw.
              commands={allCommands}
              prefs={commandPrefs}
              onSave={saveCommandPrefs}
              onBack={() => setCommandsPage(false)}
            />
          </div>
        </OverlayGuard>
      )}

      {/* The shared module builder over the whole shell; it holds no engine link, so no factory banks and no live params (docs/moduleBuilder.md). */}
      {assemblyBuilder && (
        <OverlayGuard
          {...guarded}
          name="assembly builder"
          onClose={() => setAssemblyBuilder(null)}
        >
          <div className="absolute inset-0 z-30 bg-ground">
            <Suspense fallback={null}>
              <BuilderWords>
                <AssemblyBuilder
                  store={moduleStore}
                  path={assemblyBuilder.file}
                  graph={assemblyGraph}
                  vimMode={vimMode}
                  // A template lives in the library, so it opens the way a shared module does: locked.
                  readOnly={
                    isLibraryPath(assemblyBuilder.file) && !assemblyUnlocked
                  }
                  onRequestEdit={
                    isLibraryPath(assemblyBuilder.file) && !assemblyUnlocked
                      ? () => setAssemblyUnlocked(true)
                      : undefined
                  }
                  onClose={() => {
                    setAssemblyBuilder(null);
                    setAssemblyUnlocked(false);
                    bumpReload();
                  }}
                />
              </BuilderWords>
            </Suspense>
          </div>
        </OverlayGuard>
      )}

      {/* Confirm before undoing a process step — it restores a bounced audio file. */}
      <OverlayGuard {...guarded} name="undo confirm">
        <Dialog
          open={!!undoConfirm}
          onOpenChange={(o) => {
            if (!o && undoConfirm) {
              undoConfirm.resolve(false);
              setUndoConfirm(null);
            }
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{m["undo.processTitle"]()}</DialogTitle>
              <DialogDescription>
                {undoConfirm
                  ? m["undo.processBody"]({
                      files: undoConfirm.files.join(", ") || undoConfirm.label,
                    })
                  : ""}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="secondary"
                onClick={() => {
                  undoConfirm?.resolve(false);
                  setUndoConfirm(null);
                }}
              >
                {m["common.cancel"]()}
              </Button>
              <Button
                onClick={() => {
                  undoConfirm?.resolve(true);
                  setUndoConfirm(null);
                }}
              >
                {m["common.confirm"]()}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </OverlayGuard>

      {/* Every toast of the shell, above everything: bottom, and the plugin scan at the top (docs/shell.md). */}
      <OverlayGuard {...guarded} name="notifications">
        <Toaster
          phone={phone}
          dismissLabel={m["common.dismiss"]()}
          regionLabel={m["toast.region"]()}
          detailsLabel={m["pane.details"]()}
        />
      </OverlayGuard>
      {/* A LAN device asking to pair, answered here when this page runs on the engine's machine — docs/pairing.md. */}
      <OverlayGuard {...guarded} name="pairing">
        <PairRequestsPrompt engine={engineRef.current} connected={connected} />
      </OverlayGuard>
      {/* A sample, clip, patch or plugin the engine is playing the project without (engineMissing.ts). */}
      <OverlayGuard {...guarded} name="engine missing">
        <EngineMissingDialog engine={engineRef.current} />
      </OverlayGuard>
      {/* The app's own confirm/prompt, in place of the OS box that ignored the Escape ladder. */}
      <OverlayGuard {...guarded} name="question">
        <AskHostK7 />
      </OverlayGuard>
    </>
  );
}
