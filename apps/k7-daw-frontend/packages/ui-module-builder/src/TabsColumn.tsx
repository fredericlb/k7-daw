// TabsColumn.tsx — the builder's tab list, a column at the grid's LEFT as the card draws its own:
// "Every tab" for the widgets each page shows, then the tabs in order. The open one is renamed in
// place, moved up or down, or removed; `+` adds one. Every edit is panelTabs.ts, this only asks.

import { TAB_NAME_MAX } from "@studio/k7-wasm/consts";
import {
  addTab,
  moveTab,
  type PageRef,
  removeTab,
  renameTab,
} from "@studio/k7-wasm/panel";
import { askConfirm } from "@studio/project-shell/ask";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "@studio/ui/icons";
import { cn } from "@studio/ui/lib/utils";
import { useEffect, useState } from "react";
import { useBuilderLabels } from "./labels";
import type { ModuleUI } from "./moduleUi";

export function TabsColumn({
  ui,
  at,
  disabled,
  onSelect,
  onChange,
}: {
  ui: ModuleUI;
  /** The map the grid is writing: a tab by position, or `null` for the widgets every tab shows. */
  at: PageRef;
  disabled?: boolean;
  onSelect: (at: PageRef) => void;
  /** The panel after a tab edit, and the tab the grid should then be on. */
  onChange: (ui: ModuleUI, at: PageRef) => void;
}) {
  const tabs = ui.tabs ?? [];
  const t = useBuilderLabels();
  // The rename field holds what is TYPED; a name refused (empty, taken) springs back on blur.
  const [draft, setDraft] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the open tab is the trigger, not an input.
  useEffect(() => setDraft(null), [at]);

  const add = () => {
    const next = addTab(ui);
    onChange(next.ui, next.at);
  };
  const remove = async (i: number) => {
    const n = Object.keys(tabs[i].widgets).length;
    if (n) {
      const agreed = await askConfirm({
        title: t.removeTabTitle(tabs[i].name),
        body: n > 1 ? t.removeTabBody(n) : t.removeTabBodyOne,
        confirmLabel: t.remove,
        danger: true,
      });
      if (!agreed) return;
    }
    const next = removeTab(ui, i);
    onChange(next, next.tabs?.length ? Math.max(0, i - 1) : null);
  };
  const move = (i: number, by: -1 | 1) => {
    const next = moveTab(ui, i, by);
    onChange(next.ui, next.at);
  };
  const commit = (i: number) => {
    if (draft !== null) onChange(renameTab(ui, i, draft), i);
    setDraft(null);
  };

  return (
    <div className="flex w-36 shrink-0 flex-col gap-0.5 border-r border-hairline p-1 text-xs">
      {tabs.length > 0 && (
        <button
          type="button"
          onClick={() => onSelect(null)}
          title={t.everyTabHint}
          className={cn(
            "rounded px-2 py-1 text-left italic",
            at === null ? "bg-row text-fg-1" : "text-fg-2 hover:text-fg-1",
          )}
        >
          {t.everyTab}
        </button>
      )}
      {tabs.map((tab, i) =>
        i === at ? (
          <div key={tab.name} className="space-y-0.5 rounded bg-row p-1">
            <input
              className="w-full rounded border border-hairline bg-ground px-1.5 py-0.5 text-xs text-fg-1 outline-none focus:border-primary"
              value={draft ?? tab.name}
              maxLength={TAB_NAME_MAX}
              disabled={disabled}
              title={t.tabNameHint(TAB_NAME_MAX)}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => commit(i)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commit(i);
                if (e.key === "Escape") setDraft(null);
              }}
            />
            <div className="flex items-center gap-0.5">
              <IconBtn
                title={t.moveUp}
                disabled={disabled || i === 0}
                onClick={() => move(i, -1)}
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title={t.moveDown}
                disabled={disabled || i === tabs.length - 1}
                onClick={() => move(i, 1)}
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                title={t.removeThisTab}
                disabled={disabled}
                onClick={() => void remove(i)}
              >
                <Trash2 className="ml-auto h-3.5 w-3.5" />
              </IconBtn>
            </div>
          </div>
        ) : (
          <button
            key={tab.name}
            type="button"
            onClick={() => onSelect(i)}
            className="truncate rounded px-2 py-1 text-left text-fg-2 hover:text-fg-1"
          >
            {tab.name}
          </button>
        ),
      )}
      <button
        type="button"
        onClick={add}
        disabled={disabled}
        title={tabs.length ? t.addTabHint : t.splitTabsHint}
        className="mt-1 flex items-center gap-1 rounded px-2 py-1 text-left text-fg-2 hover:text-fg-1 disabled:opacity-50"
      >
        <Plus className="h-3.5 w-3.5" /> {tabs.length ? t.tab : t.addTabs}
      </button>
    </div>
  );
}

function IconBtn({
  title,
  disabled,
  onClick,
  children,
}: {
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className="rounded p-0.5 text-fg-2 hover:text-fg-1 disabled:opacity-30"
    >
      {children}
    </button>
  );
}
