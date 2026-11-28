// GroupRow.tsx — a group header's row on the arrangement: its name and mute and solo, the lanes
// of its members nested under it. A plain component, not memoised: its gestures close over the
// pane's scale, which every drag frame rebuilds.

import { trackLabel } from "@studio/k7-wasm/track";
import { cn } from "@studio/ui/lib/utils";
import { ROW_H } from "@studio/ui-timeline/lanes";
import type { JSX } from "react";
import { m } from "../../paraglide/messages.js";
import { type Row, rowKey } from "../../rows";
import type { useVerbs } from "../../state/shellStore";
import { GUTTER_STICKY, LABEL_SELECTED, UNDER_NAMES } from "./shared";
import type { useTimelineStatus } from "./useTimelineStatus";

interface GroupRowDeps {
  GUTTER: number;
  gutterProps: (row: Row) => {
    onPointerDown: (e: React.PointerEvent) => void;
    onClick: (e: React.MouseEvent) => void;
    onDoubleClick: () => void;
  };
  inSel: boolean;
  labelled: boolean;
  laneW: number;
  onContextMenu: ReturnType<typeof useVerbs>["openContextMenu"];
  row: Extract<Row, { kind: "group" }>;
  selBox: ReturnType<typeof useTimelineStatus>["selBox"];
  selSlice: (b: { beatLo: number; beatHi: number }) => JSX.Element;
}

export function GroupRow(d: GroupRowDeps) {
  const {
    GUTTER,
    gutterProps,
    inSel,
    labelled,
    laneW,
    onContextMenu,
    row,
    selBox,
    selSlice,
  } = d;
  return (
    <div
      key={`group:${row.group.id}`}
      role="group"
      aria-label={row.group.name}
      // Hit-tested by the shift-drag selection, as laneAtPoint does with data-lane-track.
      data-sel-row={rowKey(row)}
      className={cn(
        "flex border-b border-(--k7-hairline-row)",
        // A group dims on its own flag only: with no lane of its own, the mixer-wide solo rule doesn't reach the header.
        row.group.mute && "opacity-50",
      )}
      style={{ height: ROW_H }}
      // Right-click a group header → its mute/solo commands.
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.(
          { kind: "group", id: row.group.id },
          e.clientX,
          e.clientY,
        );
      }}
    >
      <div
        style={{ width: GUTTER }}
        {...gutterProps(row)}
        className={cn(
          "flex shrink-0 cursor-pointer select-none items-center gap-1 border-r border-hairline px-2",
          GUTTER_STICKY,
          inSel && "bg-primary/20",
          labelled && LABEL_SELECTED,
        )}
      >
        {row.group.color && (
          <span
            className="size-2 shrink-0 rounded-sm"
            style={{ background: row.group.color }}
          />
        )}
        <span
          className={cn(
            "truncate font-semibold",
            row.group.solo && "text-solo",
          )}
          title={m["tl.groupTitle"]({ name: row.group.name })}
        >
          {/* Stripped like a track row's: a group can pin its position too, and the full name stays in the title. */}
          {trackLabel(row.group.name)}
        </span>
      </div>
      <div
        className={cn("relative overflow-hidden bg-row/60", UNDER_NAMES)}
        style={{ width: laneW }}
      >
        {inSel && selBox && selSlice(selBox)}
      </div>
    </div>
  );
}
