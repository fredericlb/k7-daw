// ModuleChooserPreview.tsx — the chooser's right side: the module (or the engine lit) as the card it will be in
// a chain, and the sentence its file ends with. The panel is read off the files as the module builder reads it;
// a module with no file (an input, a curve) shows its words alone.

import type { WebModuleUI } from "@studio/graph-model";
import { readUi } from "@studio/k7-wasm/panel";
import { ModulePreview } from "@studio/ui-chains-react/module-preview";
import { useEffect, useState } from "react";
import { moduleStore } from "../api";
import { STUDIO_ICONS } from "../chainsIcons";
import { m } from "../paraglide/messages.js";
import type { ChooserEntry } from "./moduleChooserModel";

/** The panel a module file draws: its `ui.k7x` when there is one, else a `ui(…)` written in the file itself. */
async function panelOf(file: string): Promise<WebModuleUI | null> {
  const beside = await moduleStore.moduleUi(file);
  if (beside.exists) return readUi(beside.content, true).ui;
  const own = await moduleStore.read(file);
  return own ? readUi(own).ui : null;
}

const NO_PARAMS: Record<string, number> = {};
const noCommand = () => undefined;

export function ModuleChooserPreview({
  entry,
  engine,
}: {
  entry: ChooserEntry;
  /** The engine lit, when the module runs as more than one. */
  engine?: string;
}) {
  const lit = entry.engines.find((e) => e.name === engine);
  const file = lit?.path ?? entry.path;
  const [ui, setUi] = useState<{ file: string; ui: WebModuleUI | null }>();
  useEffect(() => {
    if (!file) return;
    let alive = true;
    // An engine without a panel of its own wears its module's.
    void panelOf(file)
      .then(
        async (own) =>
          own ??
          (entry.path && file !== entry.path ? panelOf(entry.path) : null),
      )
      .catch(() => null)
      .then((found) => alive && setUi({ file, ui: found }));
    return () => {
      alive = false;
    };
  }, [file, entry.path]);
  const shown = ui && ui.file === file ? ui.ui : null;
  const description = lit?.description ?? entry.description;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="min-w-0">
        <div className="truncate font-mono text-base text-fg-1">
          {entry.label}
          {engine && <span className="text-fg-2"> · {engine}</span>}
        </div>
        {entry.hint && (
          <div className="truncate font-mono text-xs text-fg-2">
            {entry.hint}
          </div>
        )}
      </div>
      {description && <p className="text-sm text-fg-2">{description}</p>}
      <div className="min-h-40 flex-1 overflow-hidden rounded-md border border-hairline">
        {shown ? (
          <ModulePreview
            icons={STUDIO_ICONS}
            command={noCommand}
            name={engine ?? entry.pick.name}
            path={file ?? entry.pick.ref}
            ui={shown}
            params={NO_PARAMS}
          />
        ) : (
          <div className="grid h-full place-items-center px-3 text-center text-sm text-fg-2">
            {file ? m["chooser.noPanel"]() : m["chooser.noFile"]()}
          </div>
        )}
      </div>
    </div>
  );
}
