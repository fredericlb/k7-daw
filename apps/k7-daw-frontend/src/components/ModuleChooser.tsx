// ModuleChooser.tsx — "which module, which engine?" as a popin: the modules in one column, grouped as the
// catalogue files them, the highlighted module's engines in the next, and its card and description beside them.
// Opened by the `+` on a graph arrow, and by a node's engine button with its module fixed. Nothing runs here:
// the pick is handed back (docs/moduleChooser.md).

import { Button } from "@studio/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@studio/ui/dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { m } from "../paraglide/messages.js";
import { ModuleChooserPreview } from "./ModuleChooserPreview";
import type { ModulePick } from "./ModulePicker";
import type { ChooserEntry, ChooserSection } from "./moduleChooserModel";

const COLUMN =
  "flex min-h-0 flex-col overflow-y-auto rounded-md border border-hairline bg-menu py-1 text-sm";
const ROW =
  "flex w-full items-center justify-between gap-3 px-3 py-1 text-left outline-none hover:bg-row focus-visible:bg-row";

export function ModuleChooser({
  mode,
  sections,
  query,
  onQuery,
  current,
  onPick,
  onClose,
}: {
  /** `add` places a new node; `engine` switches a node's engine, its module fixed. */
  mode: "add" | "engine";
  /** What the modules column lists, already filtered by `query`. */
  sections: ChooserSection[];
  /** The search field; absent when the module is fixed and only its engine is chosen. */
  query?: string;
  onQuery?: (q: string) => void;
  /** What is lit when it opens: the node's module and engine, for the engine button. */
  current?: { key: string; engine?: string };
  onPick: (pick: ModulePick, engine?: string) => void;
  onClose: () => void;
}) {
  const entries = useMemo(() => sections.flatMap((s) => s.entries), [sections]);
  const [lit, setLit] = useState(current?.key);
  const entry: ChooserEntry | undefined =
    entries.find((e) => e.key === lit) ?? entries[0];
  const [engine, setEngine] = useState(current?.engine);
  // A module highlighted anew lights its default engine, the first one listed.
  const engineOn =
    entry?.engines.find((e) => e.name === engine)?.name ??
    entry?.engines[0]?.name;
  const litRow = useRef<HTMLButtonElement | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolled when the lit row changes, not on every render.
  useEffect(() => {
    litRow.current?.scrollIntoView({ block: "nearest" });
  }, [entry?.key]);

  const light = (e: ChooserEntry) => {
    setLit(e.key);
    setEngine(undefined);
  };
  const pick = (e: ChooserEntry | undefined, name?: string) => {
    if (!e) return;
    const chosen = e.engines.length > 1 ? (name ?? engineOn) : undefined;
    // A new node runs its module's default without being told; a node switching is told whichever.
    const asked =
      mode === "add" && chosen === e.engines[0]?.name ? undefined : chosen;
    onPick(e.pick, asked);
  };
  // Up and down walk the modules, Enter picks the lit one with the lit engine.
  const onKeyDown = (ev: React.KeyboardEvent) => {
    const at = entry ? entries.indexOf(entry) : -1;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      const next = entries[at + (ev.key === "ArrowDown" ? 1 : -1)];
      if (next) light(next);
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      pick(entry);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="h-[min(36rem,85dvh)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-[min(64rem,95vw)]"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-3 pe-9">
          <DialogTitle className="type-title shrink-0">
            {mode === "add" ? m["chooser.title"]() : m["chooser.engineTitle"]()}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {m["chooser.help"]()}
          </DialogDescription>
          {onQuery && (
            <input
              autoFocus
              value={query ?? ""}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={m["module.search"]()}
              aria-label={m["module.searchLabel"]()}
              spellCheck={false}
              autoComplete="off"
              className="min-w-0 flex-1 rounded border border-hairline bg-transparent px-2 py-1 font-mono text-sm outline-none focus:border-primary placeholder:text-faint"
            />
          )}
        </div>
        <div className="grid min-h-0 grid-cols-[minmax(12rem,1fr)_minmax(9rem,0.7fr)_minmax(18rem,1.6fr)] gap-3">
          <div
            className={COLUMN}
            role="listbox"
            aria-label={m["chooser.modules"]()}
          >
            {sections.length === 0 && (
              <div className="px-3 py-2 text-fg-2">{m["module.noMatch"]()}</div>
            )}
            {sections.map((s) => (
              <div key={s.key}>
                {s.label && (
                  <div className="px-3 pb-0.5 pt-2 text-[11px] uppercase tracking-wide text-fg-2">
                    {s.label}
                  </div>
                )}
                {s.entries.map((e) => (
                  <button
                    key={e.key}
                    ref={e.key === entry?.key ? litRow : undefined}
                    type="button"
                    role="option"
                    aria-selected={e.key === entry?.key}
                    title={e.hint}
                    className={`${ROW} ${e.key === entry?.key ? "bg-row text-fg-1" : ""}`}
                    onClick={() => light(e)}
                    onDoubleClick={() => pick(e)}
                  >
                    <span className="truncate font-mono">{e.label}</span>
                    {e.engines.length > 1 && (
                      <span className="shrink-0 font-mono text-xs text-fg-2">
                        {e.engines.length}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div
            className={COLUMN}
            role="listbox"
            aria-label={m["preset.engine"]()}
          >
            <div className="px-3 pb-0.5 pt-2 text-[11px] uppercase tracking-wide text-fg-2">
              {m["preset.engine"]()}
            </div>
            {entry && entry.engines.length > 1 ? (
              entry.engines.map((e, i) => (
                <button
                  key={e.name}
                  type="button"
                  role="option"
                  aria-selected={e.name === engineOn}
                  title={e.description}
                  className={`${ROW} ${e.name === engineOn ? "bg-row text-fg-1" : ""}`}
                  onClick={() => setEngine(e.name)}
                  onDoubleClick={() => pick(entry, e.name)}
                >
                  <span className="truncate font-mono">{e.name}</span>
                  {i === 0 && (
                    <span className="shrink-0 text-xs text-fg-2">
                      {m["chooser.default"]()}
                    </span>
                  )}
                </button>
              ))
            ) : (
              <div className="px-3 py-1 text-fg-2">
                {m["chooser.oneEngine"]()}
              </div>
            )}
          </div>
          <div className="flex min-h-0 flex-col gap-3">
            {entry && (
              <ModuleChooserPreview
                entry={entry}
                engine={entry.engines.length > 1 ? engineOn : undefined}
              />
            )}
            <Button
              className="self-end"
              disabled={!entry}
              onClick={() => pick(entry)}
            >
              {mode === "add" ? m["chooser.pick"]() : m["chooser.choose"]()}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
