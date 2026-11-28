// AutomationRow.tsx — one automation curve's row under its lane: the points over the beats and the
// header that names the parameter. A plain component, not memoised: its points are drawn on the
// pane's scale, which every zoom and drag frame rebuilds.

import { beatsToPosition } from "@studio/k7-wasm/timecode";
import { cn } from "@studio/ui/lib/utils";
import { ROW_H } from "@studio/ui-timeline/lanes";
import { nearestTick } from "@studio/ui-timeline/ticks";
import { type Row, rowKey } from "../../rows";
import type { useVerbs } from "../../state/shellStore";
import type { WebAutomationLane, WebProject, WebTrack } from "../../types";
import { AutomationHeader } from "../AutomationHeader";
import { AutomationPoints } from "./AutomationPoints";
import { GUTTER_STICKY, UNDER_NAMES } from "./shared";

interface AutomationRowDeps {
  GUTTER: number;
  bars: number[];
  beatLo: number;
  gutterProps: (row: Row) => {
    onPointerDown: (e: React.PointerEvent) => void;
    onClick: (e: React.MouseEvent) => void;
    onDoubleClick: () => void;
  };
  lane: WebAutomationLane;
  onContextMenu: ReturnType<typeof useVerbs>["openContextMenu"];
  ppb: number;
  proj: WebProject;
  pts: { b: number; tc: string; v: number }[];
  readOnly: boolean;
  row: { kind: "automation"; track: WebTrack; lane: WebAutomationLane };
  runCommand: ReturnType<typeof useVerbs>["runCommand"];
  x: (beat: number) => number;
}

export function AutomationRow(d: AutomationRowDeps) {
  const {
    GUTTER,
    bars,
    beatLo,
    gutterProps,
    lane,
    onContextMenu,
    ppb,
    proj,
    pts,
    readOnly,
    row,
    runCommand,
    x,
  } = d;
  return (
    <div
      key={rowKey(row)}
      data-sel-row={rowKey(row)}
      className="flex border-(--k7-hairline-row) border-b opacity-80"
      style={{ height: ROW_H }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        // The MOMENT under the pointer, snapped to a tick the ruler actually drew — what makes the `curve point …` verbs act where you aimed.
        const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const raw = Math.max(0, beatLo + (e.clientX - box.left - GUTTER) / ppb);
        onContextMenu?.(
          {
            kind: "curve-point",
            curve: row.lane.curve,
            param: row.lane.param,
            module: row.lane.module,
            tc: beatsToPosition(
              nearestTick(bars, raw) ?? raw,
              proj?.timeSigNumerator ?? 4,
              proj?.timeSigDenominator ?? 4,
            ),
          },
          e.clientX,
          e.clientY,
        );
      }}
    >
      <AutomationHeader
        module={lane.module}
        param={lane.param}
        curve={lane.curve}
        width={GUTTER}
        gutter={gutterProps(row)}
        className={cn(
          "flex shrink-0 cursor-pointer select-none items-center gap-1 truncate border-r border-hairline px-2 text-[11px] text-fg-2",
          GUTTER_STICKY,
          // Indented past its lane: the knob belongs to the lane above.
          "pl-5",
        )}
      />
      <div className={cn("relative flex-1 overflow-hidden", UNDER_NAMES)}>
        <AutomationPoints
          curve={lane.curve}
          param={lane.param}
          points={pts}
          rowH={ROW_H}
          x={x}
          beatAt={(localX) => beatLo + localX / ppb}
          tcAt={(beat) =>
            beatsToPosition(
              nearestTick(bars, beat) ?? beat,
              proj?.timeSigNumerator ?? 4,
              proj?.timeSigDenominator ?? 4,
            )
          }
          readOnly={readOnly}
          run={(line) => void runCommand(line)}
          onMenu={(tc, cx, cy) =>
            onContextMenu?.(
              {
                kind: "curve-point",
                curve: lane.curve,
                param: lane.param,
                module: lane.module,
                tc,
              },
              cx,
              cy,
            )
          }
        />
      </div>
    </div>
  );
}
