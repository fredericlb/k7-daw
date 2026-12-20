// ModuleChooserHosts.tsx — the two ways the module chooser opens: to ADD a module (any module, searchable, its
// engine picked with it), and to switch a node's ENGINE (its module fixed). Each holds the little state its
// caller should not: the query, and the one row a fixed module makes.

import type { NodeEngines } from "@studio/ui-chains-react";
import { useMemo, useState } from "react";
import { m } from "../paraglide/messages.js";
import { ModuleChooser } from "./ModuleChooser";
import {
  extraBranches,
  type ModulePick,
  type PickerModule,
  parseBaseRef,
} from "./ModulePicker";
import { type ChooserSection, chooserSections } from "./moduleChooserModel";

/** The `+` on a graph arrow, or a right-click on the canvas: which module, and which engine. */
export function AddModuleChooser({
  modules,
  onPick,
  onClose,
}: {
  modules: PickerModule[];
  onPick: (pick: ModulePick, engine?: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const sections = useMemo(
    () =>
      chooserSections(modules, extraBranches(), query, m["chooser.results"]()),
    [modules, query],
  );
  return (
    <ModuleChooser
      mode="add"
      sections={sections}
      query={query}
      onQuery={setQuery}
      onPick={onPick}
      onClose={onClose}
    />
  );
}

/** A node's engine button: its module alone, its engines beside it, the one it runs lit. */
export function EngineChooser({
  modules,
  engines,
  onEngine,
  onClose,
}: {
  modules: PickerModule[];
  engines: NodeEngines;
  onEngine: (name: string) => void;
  onClose: () => void;
}) {
  const sections = useMemo((): ChooserSection[] => {
    const row = engines.uses
      ? modules.find((x) => x.ref === engines.uses)
      : undefined;
    const ref = engines.uses ?? "";
    const parsed = parseBaseRef(ref);
    // A module the catalogue does not list (the project's own) still offers the names its node knows.
    const listed = row?.engines?.length
      ? row.engines
      : engines.names.map((name) => ({ name }));
    return [
      {
        key: "module",
        label: "",
        entries: [
          {
            key: `b:${ref}`,
            label: parsed.name,
            hint: ref,
            pick: {
              ref,
              namespace: parsed.namespace,
              type: parsed.type ?? "",
              name: parsed.name,
            },
            description: row?.description,
            engines: listed,
            path: row?.path,
          },
        ],
      },
    ];
  }, [modules, engines]);
  return (
    <ModuleChooser
      mode="engine"
      sections={sections}
      current={{ key: `b:${engines.uses ?? ""}`, engine: engines.current }}
      onPick={(_pick, engine) => {
        if (engine && engine !== engines.current) onEngine(engine);
        onClose();
      }}
      onClose={onClose}
    />
  );
}
