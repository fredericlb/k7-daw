// moduleChooserModel.ts — what the module chooser lists: the picker's tree flattened into one titled section
// per type and category, each entry carrying what its catalogue row says (description, engines, file).
// What a reader would get wrong: the order and the search are ModulePicker's own, so both pickers agree.

import type { CatalogueEngine } from "@studio/web-protocol";
import {
  buildTree,
  type ModulePick,
  type PickerModule,
  parseBaseRef,
  searchBuiltins,
  searchModules,
} from "./ModulePicker";
import type { TreeNode } from "./TreePicker";

/** One row of the modules column. */
export interface ChooserEntry {
  key: string;
  label: string;
  hint?: string;
  pick: ModulePick;
  description?: string;
  /** Its engines, the default first; empty for a module that runs as one thing. */
  engines: CatalogueEngine[];
  /** Its module file, for the preview's panel. */
  path?: string;
}

/** One titled group of the modules column. */
export interface ChooserSection {
  key: string;
  label: string;
  entries: ChooserEntry[];
}

function entryOf(
  n: TreeNode<ModulePick>,
  rows: Map<string, PickerModule>,
): ChooserEntry | null {
  if (!n.entry) return null;
  const row = rows.get(n.entry.ref);
  return {
    key: n.key,
    label: n.label,
    hint: n.hint,
    pick: n.entry,
    description: row?.description,
    engines: row?.engines ?? [],
    path: row?.path,
  };
}

/** The tree's levels down to the leaves, each run of leaves a section titled by the levels above it. */
function sectionsOf(
  nodes: TreeNode<ModulePick>[],
  rows: Map<string, PickerModule>,
  trail: string[],
  out: ChooserSection[],
) {
  const leaves = nodes
    .map((n) => entryOf(n, rows))
    .filter((e): e is ChooserEntry => !!e);
  if (leaves.length)
    out.push({
      key: trail.join("/"),
      label: trail.join(" / "),
      entries: leaves,
    });
  for (const n of nodes)
    if (n.children) sectionsOf(n.children, rows, [...trail, n.label], out);
}

/** Whether one of a module's engines is named with `q` in it, case aside. */
function engineMatches(m: PickerModule, q: string): boolean {
  const ql = q.toLowerCase();
  return (m.engines ?? []).some((e) => e.name.toLowerCase().includes(ql));
}

/** Every section the chooser lists for `query`: the browsing tree when it is empty, one section of matches otherwise. */
export function chooserSections(
  modules: PickerModule[],
  extra: TreeNode<ModulePick>[],
  query: string,
  resultsLabel: string,
): ChooserSection[] {
  const rows = new Map(modules.map((m) => [m.ref, m]));
  const q = query.trim();
  if (q) {
    const hits = [...searchBuiltins(q), ...searchModules(modules, q)]
      .map((n) => entryOf(n, rows))
      .filter((e): e is ChooserEntry => !!e);
    // A module is found by its engines too: `violin` finds the strings.
    const seen = new Set(hits.map((e) => e.pick.ref));
    for (const m of modules) {
      if (seen.has(m.ref) || !engineMatches(m, q)) continue;
      const p = parseBaseRef(m.ref);
      const type = p.type ?? m.category;
      if (!type) continue;
      hits.push({
        key: `e:${m.ref}`,
        label: p.name,
        hint: m.ref,
        pick: { ref: m.ref, namespace: p.namespace, type, name: p.name },
        description: m.description,
        engines: m.engines ?? [],
        path: m.path,
      });
    }
    return hits.length
      ? [{ key: "results", label: resultsLabel, entries: hits }]
      : [];
  }
  const out: ChooserSection[] = [];
  sectionsOf([...buildTree(modules), ...extra], rows, [], out);
  return out;
}
