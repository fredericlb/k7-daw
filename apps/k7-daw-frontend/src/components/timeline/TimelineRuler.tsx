// TimelineRuler.tsx — the sticky top row: the lane button and tool menu in its corner, then the ruler,
// which seeks on a click, sweeps a selection on a horizontal drag, zooms on a vertical one and
// draws the markers, the tasks and the loop.

import { beatsToPosition } from "@studio/k7-wasm/timecode";
import type { TaskAt } from "@studio/k7-wasm/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@studio/ui/dropdown-menu";
import { ListTodo, Music, Plus } from "@studio/ui/icons";
import { cn } from "@studio/ui/lib/utils";
import { MARKER_COLOR, ROW_H } from "@studio/ui-timeline/lanes";
import { zoomCeiling } from "@studio/ui-timeline/panZoom";
import { nearestTick } from "@studio/ui-timeline/ticks";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { m } from "../../paraglide/messages.js";
import { type Row, rowKey } from "../../rows";
import { ToolMenu } from "../../shell/ToolMenu";
import type { Setter } from "../../state/overlaySlice";
import type { useVerbs } from "../../state/shellStore";
import type { Tool } from "../../timelineTools";
import { TrackIcon } from "../../trackIcons";
import type { WebMarker, WebProject, WebTimeline } from "../../types";
import { type RulerMode, RulerTicks, type rulerScale } from "../Ruler";
import {
  MIN_ZOOM_OUT,
  NEW_TRACK_BTN,
  type Selection,
  type Viewport,
} from "./shared";
import type { useClipDrag } from "./useClipDrag";

interface TimelineRulerDeps {
  GUTTER: number;
  availW: number;
  barStride: ReturnType<typeof rulerScale>["barStride"];
  bars: number[];
  beatHi: number;
  beatLo: number;
  feedTimecodeRef: ReturnType<typeof useClipDrag>["feedTimecodeRef"];
  hoverTask: { beat: number; text: string } | null;
  laneW: number;
  loop: { lo: number; hi: number } | null;
  onContextMenu: ReturnType<typeof useVerbs>["openContextMenu"];
  onNewLane: (() => void) | undefined;
  onNewVideoTrack: (() => void) | undefined;
  onSeek: ReturnType<typeof useVerbs>["seek"];
  onToolLine: ((line: string) => void) | undefined;
  picking: boolean;
  ppb: number;
  proj: WebProject;
  scrollRef: RefObject<HTMLDivElement | null>;
  selRef: RefObject<Selection | null>;
  setHoverMarker: Dispatch<SetStateAction<string | null>>;
  setHoverTask: Dispatch<SetStateAction<{ beat: number; text: string } | null>>;
  setSel: Dispatch<SetStateAction<Selection | null>>;
  setTool: Setter<Tool>;
  shownTimeline: WebTimeline | null;
  tickProps: {
    mode: RulerMode;
    beatLo: number;
    lastBeat: number;
    unit: number;
    barBeats: number;
    bps: number;
    secStep: number;
    fps: number | undefined;
  };
  togglePicking: () => void;
  tool: Tool;
  tsDen: number;
  tsNum: number;
  view: Viewport | null;
  visMarkers: WebMarker[];
  visRows: Row[];
  visTasks: {
    line: number;
    text: string;
    done: boolean;
    at?: TaskAt | undefined;
    beat: number;
  }[];
  x: (beat: number) => number;
  zoomAtX: (next: number, clientX: number) => void;
  zoomX: number;
}

export function TimelineRuler(d: TimelineRulerDeps) {
  const {
    GUTTER,
    availW,
    barStride,
    bars,
    beatHi,
    beatLo,
    feedTimecodeRef,
    hoverTask,
    laneW,
    loop,
    onContextMenu,
    onNewLane,
    onNewVideoTrack,
    onSeek,
    onToolLine,
    picking,
    ppb,
    proj,
    scrollRef,
    selRef,
    setHoverMarker,
    setHoverTask,
    setSel,
    setTool,
    shownTimeline,
    tickProps,
    togglePicking,
    tool,
    tsDen,
    tsNum,
    view,
    visMarkers,
    visRows,
    visTasks,
    x,
    zoomAtX,
    zoomX,
  } = d;
  return (
    <>
      {/* ruler */}
      <div
        className="sticky top-0 z-40 flex bg-ground"
        style={{ height: ROW_H }}
      >
        {/* The corner: sticky BOTH ways, and needing no ground of its own since the ruler row is opaque across the full width. */}
        <div
          style={{ width: GUTTER }}
          className="sticky left-0 z-10 flex shrink-0 items-center border-r border-hairline bg-ground px-1"
        >
          {/* NEW TRACK, in the corner: the one place above the lanes that scrolls with neither axis, and `track new` like everything else. */}
          {/* One button, two shapes: a song with no frame has one kind of lane, so a menu of one would be a click for nothing. */}
          {/* The tool, left of "+ lane"; a host with no tool line (a second device) draws the pointer alone. */}
          {onToolLine && (
            <ToolMenu
              picking={picking}
              onPicking={togglePicking}
              tool={tool}
              onTool={(t) => {
                setTool(t);
                if (t !== "pointer") setSel(null);
              }}
              className={`${NEW_TRACK_BTN} mr-1 px-2`}
            />
          )}
          {onNewLane &&
            (onNewVideoTrack && !shownTimeline ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    title={m["tl.newLane"]()}
                    className={NEW_TRACK_BTN}
                  >
                    <Plus className="h-3 w-3" />
                    {m["tl.lane"]()}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem
                    className="gap-2 text-xs"
                    onSelect={onNewLane}
                  >
                    <Music className="h-3.5 w-3.5 opacity-70" />
                    {m["tl.audioLane"]()}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="gap-2 text-xs"
                    onSelect={onNewVideoTrack}
                  >
                    {/* The camcorder every picture lane wears, so the entry and the row it makes are one thing. */}
                    <TrackIcon
                      name=""
                      video
                      className="h-3.5 w-3.5 opacity-70"
                    />
                    {m["tl.videoLane"]()}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <button
                type="button"
                onClick={onNewLane}
                title={
                  shownTimeline
                    ? m["tl.newTimelineLane"]()
                    : m["tl.newLaneOnly"]()
                }
                className={NEW_TRACK_BTN}
              >
                <Plus className="h-3 w-3" />
                {m["tl.lane"]()}
              </button>
            ))}
        </div>
        {/* The ruler is both the transport scrubber and a time-range selector — click seeks, drag sweeps `v`'s rectangle (docs/timeline.md). */}
        <div
          className="relative cursor-pointer overflow-hidden font-mono"
          style={{ width: laneW }}
          onMouseDown={(e) => {
            // A macOS Ctrl+click is the context menu's, not a seek: answered here, it cleared the selection the menu then looped.
            if (e.button !== 0 || e.ctrlKey) return;
            if (!visRows.length) return;
            const el = e.currentTarget;
            const rect = el.getBoundingClientRect();
            const startX = e.clientX;
            const startY = e.clientY;
            const cellAt = (cx: number) =>
              Math.max(
                beatLo,
                Math.min(beatHi, Math.floor(beatLo + (cx - rect.left) / ppb)),
              );
            const startBeat = cellAt(startX);
            const firstRow = rowKey(visRows[0]);
            const lastRow = rowKey(visRows[visRows.length - 1]);
            // 0 = undecided, 1 = horizontal select, -1 = vertical zoom
            let gesture: 0 | 1 | -1 = 0;
            let dragged = false;
            const zoomStart = zoomX;
            const GESTURE_SLOP = 4; // px before committing to a gesture
            const onMove = (ev: MouseEvent) => {
              const dx = ev.clientX - startX;
              const dy = ev.clientY - startY;
              if (gesture === 0) {
                if (Math.abs(dx) < GESTURE_SLOP && Math.abs(dy) < GESTURE_SLOP)
                  return;
                gesture = Math.abs(dy) > Math.abs(dx) ? -1 : 1;
                if (gesture === -1) el.style.cursor = "ns-resize";
              }
              if (gesture === -1) {
                // Vertical drag → zoom, 1.005 per px; the ceiling is the pane's, not a constant of its own.
                const next = Math.max(
                  view ? 1 : MIN_ZOOM_OUT,
                  Math.min(zoomCeiling(availW), zoomStart * 1.005 ** -dy),
                );
                // Anchor: keep the beat under the cursor fixed after the width change, through the package — see useHZoom's `zoomAt`.
                zoomAtX(next, startX);
              } else {
                // Horizontal drag → selection
                if (!dragged && Math.abs(dx) <= GESTURE_SLOP) return;
                dragged = true;
                const headBeat = cellAt(ev.clientX);
                setSel((s) =>
                  s &&
                  s.anchor.row === firstRow &&
                  s.anchor.beat === startBeat &&
                  s.head.row === lastRow &&
                  s.head.beat === headBeat
                    ? s
                    : {
                        anchor: { row: firstRow, beat: startBeat },
                        head: { row: lastRow, beat: headBeat },
                      },
                );
              }
            };
            const onUp = () => {
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
              el.style.cursor = "";
              if (gesture === -1) return; // zoom gesture — nothing to undo
              if (dragged) return; // selection stays
              setSel(null); // plain click deselects and seeks
              // Snapped to the nearest tick the ruler DREW: `bars` is that list, so the grid you see and the positions you can land on agree.
              const raw = Math.max(0, beatLo + (startX - rect.left) / ppb);
              const beat = nearestTick(bars, raw) ?? raw;
              // If the bar is asking for a timecode, the click ANSWERS it and the transport stays put — only a click, never a drag.
              if (feedTimecodeRef.current) {
                feedTimecodeRef.current(
                  beatsToPosition(beat, tsNum, tsDen),
                  false,
                );
                return;
              }
              onSeek?.((beat * 60) / proj.tempo);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
            e.preventDefault();
          }}
          onContextMenu={(e) => {
            // Right-click the ruler → 'add marker here', snapped to the same drawn tick a left-click seek uses (docs/timeline.md).
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            const raw = Math.max(0, beatLo + (e.clientX - rect.left) / ppb);
            const at = nearestTick(bars, raw) ?? raw;
            onContextMenu?.(
              {
                kind: "marker-add",
                tc: beatsToPosition(at, tsNum, tsDen),
                // The same precedence `toggleLoop` applies: a selection is looped, otherwise a loop is cleared.
                loop: selRef.current ? "set" : loop ? "clear" : undefined,
              },
              e.clientX,
              e.clientY,
            );
          }}
        >
          {/* The RULES always draw; only the NUMBERS thin out, strided on the bar's own index so scrolling never moves them (ticks.ts). */}
          <RulerTicks
            {...tickProps}
            ppb={ppb}
            barStride={barStride}
            scroller={scrollRef}
          />
          {/* The transport loop region over its bar range; the ENGINE does the wrapping, this only shows what is looping. */}
          {loop && (
            <div
              className="pointer-events-none absolute top-0 z-10 h-full border-x-2 border-warn bg-warn/20"
              style={{
                left: x(loop.lo),
                width: (loop.hi + 1 - loop.lo) * ppb,
              }}
              title={m["tl.loopRegion"]()}
            />
          )}
          {/* Marker handles: a diamond flag in the ruler, hover for the name and right-click to delete; the full line is drawn below. */}
          {visMarkers.map((mk) => (
            <div
              key={mk.tc}
              className="absolute top-0 z-20 h-full -translate-x-1/2 cursor-pointer"
              style={{ left: x(mk.beat), width: 12 }}
              title={mk.name}
              onMouseEnter={() => setHoverMarker(mk.name)}
              onMouseLeave={() =>
                setHoverMarker((n) => (n === mk.name ? null : n))
              }
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation(); // don't also fire the ruler's "add marker"
                onContextMenu?.(
                  { kind: "marker", name: mk.name },
                  e.clientX,
                  e.clientY,
                );
              }}
            >
              <div
                className="absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rotate-45"
                style={{ background: MARKER_COLOR }}
              />
            </div>
          ))}
          {/* Task flags at the ruler's foot: hover for the text; a click falls through to the ruler, which seeks there. */}
          {visTasks.map((t) => (
            <button
              type="button"
              key={`task:${t.line}`}
              className={cn(
                "absolute bottom-0 z-20 -translate-x-1/2 border-0 bg-transparent p-0",
                t.done ? "text-faint" : "text-warn",
              )}
              style={{ left: x(t.beat) }}
              aria-label={t.text}
              onMouseEnter={() => setHoverTask({ beat: t.beat, text: t.text })}
              onMouseLeave={() => setHoverTask(null)}
              onFocus={() => setHoverTask({ beat: t.beat, text: t.text })}
              onBlur={() => setHoverTask(null)}
            >
              <ListTodo className="h-3 w-3" />
            </button>
          ))}
        </div>
        {/* The hovered task's text, hung under the ruler: inside it, the ruler's own clipping would cut it off. */}
        {hoverTask && (
          <div
            className="pointer-events-none absolute z-50 max-w-xs rounded border border-hairline bg-menu px-2 py-1 text-xs text-fg-1 shadow"
            style={{ top: ROW_H, left: GUTTER + x(hoverTask.beat) }}
          >
            {hoverTask.text}
          </div>
        )}
      </div>

      {/* lanes — group headers with their members nested under them. */}
    </>
  );
}
