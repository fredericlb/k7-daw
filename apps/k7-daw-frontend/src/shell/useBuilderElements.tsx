// useBuilderElements.tsx — the two builders drawn in the editor's place, each null while closed: EditorTab reads
// a null as "draw the editor", so these stay elements the shell builds and never a component
// that is always there.

import type { EngineInputDevice, ParamMeta } from "@studio/engine-browser";
import type { PluginParamsStore } from "@studio/engine-browser/params";
import type { PresetInfo } from "@studio/engine-protocol";
import type { CommandJournal } from "@studio/project-shell/project";
import { ModulePreview } from "@studio/ui-chains-react/module-preview";
import type { BuilderPane } from "@studio/ui-module-builder";
import {
  type Dispatch,
  lazy,
  type RefObject,
  type SetStateAction,
  Suspense,
} from "react";
import { aiOrganize, api, moduleStore } from "../api";
import { STUDIO_ICONS } from "../chainsIcons";
import { ChainsBuilder } from "../components/ChainsBuilder";
import type { EditorHandle } from "../components/EditorTab";
import type { SetStatus } from "../hooks/useLogs";
import { BuilderWords } from "../moduleBuilderLabels";
import { PaneBoundary } from "../PaneBoundary";
import { saveLabel } from "../saveLabel";

// The two builders open on demand, and carry an editor and a language of their own: loaded then, not with the shell.
const ModuleBuilder = lazy(() =>
  import("@studio/ui-module-builder").then((mod) => ({
    default: mod.ModuleBuilder,
  })),
);
/** One frozen empty list, so a builder with no live plugin does not get a new array per render. */
const EMPTY_PRESETS: PresetInfo[] = [];
interface UseBuilderElementsDeps {
  aiEnabled: boolean;
  builder: { path: string; pane: BuilderPane } | null;
  builderNode: string | null;
  builderPlugin: { module: string; pluginId: string } | null;
  bumpReload: () => void;
  closeModuleBuilder: () => void;
  connected: boolean;
  editorRef: RefObject<EditorHandle | null>;
  inputDevices: EngineInputDevice[];
  listPresets: (module: string) => void;
  noteBuilderDirty: (d: boolean) => void;
  openBuilder: string | null;
  paneError: (name: string, e: Error) => void;
  pluginParamMeta: Record<string, Record<string, ParamMeta>>;
  pluginParamsStore: PluginParamsStore;
  presets: Record<string, PresetInfo[]>;
  pushLog: (
    kind: "cmd" | "engine" | "error" | "file" | "info" | "refused",
    text: string,
  ) => void;
  regroupInputs: (channel: number, stereo: boolean) => void;
  reloadKey: number;
  runCommand: (
    line: string,
    outcome?: { ok: boolean },
    journal?: CommandJournal,
  ) => Promise<void>;
  setBuilder: Dispatch<
    SetStateAction<{ path: string; pane: BuilderPane } | null>
  >;
  setOpenBuilder: Dispatch<SetStateAction<string | null>>;
  setPluginParam: (id: string, name: string, value: number) => void;
  setPreset: (
    module: string,
    sel: { index?: number | undefined; path?: string | undefined },
  ) => void;
  setStatus: SetStatus;
  vimMode: boolean;
}

export function useBuilderElements(d: UseBuilderElementsDeps) {
  const {
    aiEnabled,
    builder,
    builderNode,
    builderPlugin,
    bumpReload,
    closeModuleBuilder,
    connected,
    editorRef,
    inputDevices,
    listPresets,
    noteBuilderDirty,
    openBuilder,
    paneError,
    pluginParamMeta,
    pluginParamsStore,
    presets,
    pushLog,
    regroupInputs,
    reloadKey,
    runCommand,
    setBuilder,
    setOpenBuilder,
    setPluginParam,
    setPreset,
    setStatus,
    vimMode,
  } = d;
  // EditorTab's two builders, built here so its own props stay references; each is null while closed.
  const moduleBuilderEl = builder ? (
    <Suspense fallback={null}>
      <PaneBoundary
        name="module builder"
        resetKey={reloadKey}
        onError={paneError}
      >
        <BuilderWords>
          <ModuleBuilder
            // One mount per module: a module opened from the tree beside it starts clean, not on the last one's state.
            key={builder.path}
            // ONE store: the account's libraries answer at `_libraries/<name>/…` in every workspace, so a shared module is an ordinary workspace path.
            store={moduleStore}
            path={builder.path}
            kind="module"
            moduleName={builder.path.split("/").slice(-2)[0] ?? builder.path}
            paramRef={null}
            vimMode={vimMode}
            initialPane={builder.pane}
            // A library module opens EDITABLE, like the project's own: its Save is the publish — docs/sharedModules.md.
            onBack={closeModuleBuilder}
            onDirtyChange={noteBuilderDirty}
            onSaved={() => {
              bumpReload();
              // A library module saved here is live at once, so the Libraries tab is re-read.
              editorRef.current?.refreshLibraries();
            }}
            setStatus={setStatus}
            // The same save sentence as every other text pane, in the app's language.
            saveLabel={saveLabel}
            // What the plugin calls its parameters and what each spans, off `pluginParamMeta` — never the 20 Hz store, which render would read empty.
            pluginParamNames={
              builderPlugin
                ? Object.keys(pluginParamMeta[builderPlugin.pluginId] ?? {})
                : undefined
            }
            pluginParamMeta={
              builderPlugin
                ? pluginParamMeta[builderPlugin.pluginId]
                : undefined
            }
            // Ask the MACHINE what this module's plugin has, by loading one on purpose — the way out for a module the project does not wire (api.ts).
            onScanParams={api.scanPluginParams}
            // …and the same ref, opened rather than read: only for a plugin this machine SCANNED, on an instance in no project.
            onShowNativeUI={api.showPluginNativeUI}
            // The sockets an `io: in` module can listen on — empty with no engine attached, which is the honest answer.
            inputDevices={inputDevices}
            // …and the one act that changes that list, offered only with an engine attached, which is what does it.
            onRegroupInputs={connected ? regroupInputs : undefined}
            presets={
              (builderPlugin && presets[builderPlugin.module]) || EMPTY_PRESETS
            }
            onListPresets={() =>
              builderPlugin && listPresets(builderPlugin.module)
            }
            // The engine resolves both ends to the same live plugin, so which name is sent does not matter — take the builder's.
            onSetPreset={(module, sel) => setPreset(module, sel)}
            // A save into `_modules` forked: follow the copy, or the next save would fork again.
            onRelocated={(next) => {
              setBuilder({ path: next, pane: "module" });
              editorRef.current?.open(next);
            }}
            // Claude draws the panel on THIS app's backend, which holds the key — absent when it holds none.
            onAiOrganize={aiEnabled ? aiOrganize.run : undefined}
            renderPreview={({ ui, params, bases, script, stage }) => (
              <ModulePreview
                icons={STUDIO_ICONS}
                command={runCommand}
                name={builder.path.split("/").slice(-2)[0] ?? builder.path}
                path={builder.path}
                ui={script ? { ...ui, script } : ui}
                params={params}
                bases={bases}
                stage={stage}
                paramsStore={builderPlugin ? pluginParamsStore : undefined}
                onSetParam={builderPlugin ? setPluginParam : undefined}
              />
            )}
          />
        </BuilderWords>
      </PaneBoundary>
    </Suspense>
  ) : null;
  const chainsBuilderEl =
    openBuilder !== null ? (
      <PaneBoundary
        name="chains builder"
        resetKey={reloadKey}
        onError={paneError}
      >
        <ChainsBuilder
          open={openBuilder}
          focusNode={builderNode}
          vimMode={vimMode}
          onLog={pushLog}
          onClose={() => setOpenBuilder(null)}
        />
      </PaneBoundary>
    ) : null;

  return { moduleBuilderEl, chainsBuilderEl };
}
