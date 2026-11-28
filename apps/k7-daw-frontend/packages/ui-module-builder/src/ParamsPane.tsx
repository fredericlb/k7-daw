// ParamsPane.tsx — the module's parameters as a list, read-only and filtered on purpose: a row is
// DRAGGED onto a widget to bind it, never edited here. The buttons beside the filter ask the
// machine about the plugin (usePluginProbe.ts). See docs/builder.md.

import type { ParamMeta } from "@studio/engine-protocol";
import { Button } from "@studio/ui/button";
import {
  AppWindow,
  Camera,
  RefreshCw,
  SlidersHorizontal,
} from "@studio/ui/icons";
import { Input } from "@studio/ui/input";
import { Spinner } from "@studio/ui/spinner";
import { useState } from "react";
import { useBuilderLabels } from "./labels";
import { setParamDrag } from "./paramDrag";

/** One parameter as the pane lists it: its authored value, whether a widget binds it, its range. */
export interface ParamRow {
  name: string;
  value?: string;
  bound: boolean;
  meta?: ParamMeta;
}

// A long float is noise in a ~90px row; the untruncated value stays in the row's tooltip.
function shortValue(raw: string): string {
  const n = Number(raw);
  return Number.isFinite(n) && /^-?[\d.]+$/.test(raw.trim())
    ? String(Math.round(n * 1e4) / 1e4)
    : raw;
}

// The parameters, read-only and filtered on purpose — see docs/builder.md.
export function ParamsPane({
  rows,
  onScan,
  scanning,
  scanNote,
  onNativeUi,
  openingUi,
  onSnapshotBase,
  snapping,
}: {
  rows: ParamRow[];
  /** Absent ⇒ no button: a host with no engine cannot ask, and a dead control is worse than none. */
  onScan?: () => void;
  scanning?: boolean;
  /** What the last scan OR window-open answered: the empty and refused cases have no rows to show. */
  scanNote?: string | null;
  /** Absent ⇒ no button: no engine to ask, or a built-in, which draws no window. */
  onNativeUi?: () => void;
  openingUi?: boolean;
  /** Absent ⇒ no button; a base is a WRITE into the module's folder, so it follows the text's lock. */
  onSnapshotBase?: () => void;
  snapping?: boolean;
}) {
  const [q, setQ] = useState("");
  const t = useBuilderLabels();
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? rows.filter((r) => r.name.toLowerCase().includes(needle))
    : rows;

  return (
    // A pane filling the column, with no border-t: nothing is above it to be separated from.
    <div className="flex h-full min-h-0 flex-col bg-panel/30">
      <div className="flex shrink-0 items-center gap-2 border-b border-hairline px-2 py-1">
        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-fg-2" />
        <span className="hidden text-[10px] text-fg-2 sm:inline">
          {t.dragHint}
        </span>
        <span className="text-xs text-fg-2">
          {needle ? `${shown.length}/${rows.length}` : rows.length}
        </span>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t.filter}
          className="ml-auto h-6 w-32 px-2 text-xs"
        />
        {/* With the LIST and not in the header, since what it changes is this pane and not the module. */}
        {onScan && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 shrink-0 px-2 text-xs"
            disabled={scanning}
            onClick={onScan}
            title={t.scanHint}
          >
            {scanning ? (
              <Spinner size="xs" inherit />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span className="ml-1 hidden sm:inline">
              {scanning ? t.scanning : t.scan}
            </span>
          </Button>
        )}
        {/* Beside the scan and not instead of it: the two ask the same binary for different things. */}
        {onNativeUi && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 shrink-0 px-2 text-xs"
            disabled={openingUi}
            onClick={onNativeUi}
            title={t.nativeUiHint}
          >
            {openingUi ? (
              <Spinner size="xs" inherit />
            ) : (
              <AppWindow className="h-3.5 w-3.5" />
            )}
            <span className="ml-1 hidden sm:inline">
              {openingUi ? t.opening : t.nativeUi}
            </span>
          </Button>
        )}
        {/* Next to the window it reads from, and gone on a read-only module since it writes a file. */}
        {onSnapshotBase && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 shrink-0 px-2 text-xs"
            disabled={snapping}
            onClick={onSnapshotBase}
            title={t.snapshotHint}
          >
            {snapping ? (
              <Spinner size="xs" inherit />
            ) : (
              <Camera className="h-3.5 w-3.5" />
            )}
            <span className="ml-1 hidden sm:inline">
              {snapping ? t.capturing : t.snapshot}
            </span>
          </Button>
        )}
      </div>
      {scanNote && (
        <div className="shrink-0 border-b border-hairline px-2 py-1 text-[11px] text-fg-2">
          {scanNote}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto">
        {shown.length === 0 ? (
          <div className="p-3 text-xs text-fg-2">
            {rows.length === 0
              ? onScan
                ? t.noParamsScan
                : t.noParams
              : t.nothingMatches(q.trim())}
          </div>
        ) : (
          shown.map((r) => (
            <div
              key={r.name}
              // Dragging a row onto a widget is what binds it (paramDrag.ts); the range rides along with the name.
              draggable
              onDragStart={(e) =>
                setParamDrag(e.dataTransfer, { name: r.name, meta: r.meta })
              }
              title={[
                r.value === undefined ? r.name : `${r.name} = ${r.value}`,
                r.meta?.states?.length
                  ? t.rowSettings(r.meta.states.map((s) => s.label).join(", "))
                  : r.meta && t.rowRange(r.meta.min, r.meta.max),
                r.meta?.def !== undefined && t.rowDefault(String(r.meta.def)),
              ]
                .filter(Boolean)
                .join("\n")}
              className="flex cursor-grab items-baseline gap-2 px-2 py-0.5 font-mono text-xs odd:bg-row/20 hover:bg-row/40 active:cursor-grabbing"
            >
              {/* Dimmed when the file leaves the param at the plugin's own value. */}
              <span
                className={`min-w-0 flex-1 truncate ${r.value === undefined ? "text-fg-2" : "text-fg-1"}`}
              >
                {r.name}
              </span>
              {/* What the parameter spans, which is the number a knob has to be given. */}
              {/* A discrete one shows its setting count instead: that is the cue it makes a dropdown. */}
              {r.meta?.states?.length ? (
                <span className="shrink-0 text-[10px] tabular-nums text-faint">
                  {t.settingsCount(r.meta.states.length)}
                </span>
              ) : r.meta ? (
                <span className="shrink-0 text-[10px] tabular-nums text-faint">
                  {r.meta.min}…{r.meta.max}
                </span>
              ) : null}
              {r.bound && (
                <span
                  title={t.boundHint}
                  className="shrink-0 text-[10px] uppercase tracking-wide text-fg-2"
                >
                  ui
                </span>
              )}
              <span className="shrink-0 tabular-nums text-fg-2">
                {r.value === undefined ? "—" : shortValue(r.value)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
