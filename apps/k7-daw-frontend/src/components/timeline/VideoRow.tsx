// VideoRow.tsx — a picture lane's row: its shots and shapes over the beats, and the header with mute,
// solo and the camera arm. A plain component, not memoised: its shot drags close over the pane's
// scale, which every drag frame rebuilds.

import { videoNatural } from "@studio/k7-wasm/gesture";
import { trackLabel } from "@studio/k7-wasm/track";
import { cn } from "@studio/ui/lib/utils";
import type { Dispatch, JSX, SetStateAction } from "react";
import { mediaUrl } from "../../api";
import { m } from "../../paraglide/messages.js";
import { type LaneFamily, type Row, rowKey } from "../../rows";
import type { useVerbs } from "../../state/shellStore";
import { TrackIcon } from "../../trackIcons";
import type { WebTimeline, WebVideoTrack } from "../../types";
import type { VideoEdit } from "../../videoDrag";
import { LaneChip } from "./LaneChip";
import { LaneToggle } from "./LaneToggle";
import type { laneDrop } from "./laneDrop";
import { ownShots, PlacedShot } from "./PlacedShot";
import { ShotFrames } from "./ShotFrames";
import {
  type ClipWindow,
  controlLabel,
  DROP_LANE,
  DROP_ROW,
  GRAB_ROW,
  GUTTER_STICKY,
  LABEL_SELECTED,
  MIN_EVENT_PX,
  NEEDS_COPY,
  SHOT_LABEL_H,
  UNDER_NAMES,
} from "./shared";
import type { useClipDrag } from "./useClipDrag";
import type { useTimelineStatus } from "./useTimelineStatus";

interface VideoRowDeps {
  GUTTER: number;
  beginVideoDrag: ReturnType<typeof useClipDrag>["beginVideoDrag"];
  bps: number;
  cancelVideoDrag: ReturnType<typeof useClipDrag>["cancelVideoDrag"];
  clipWin: ClipWindow;
  commitVideoDrag: ReturnType<typeof useClipDrag>["commitVideoDrag"];
  dropAt: { lane: string; beat: number } | null;
  dropMark: ReturnType<typeof laneDrop>["dropMark"];
  expanded: boolean;
  gutterProps: (row: Row) => {
    onPointerDown: (e: React.PointerEvent) => void;
    onClick: (e: React.MouseEvent) => void;
    onDoubleClick: () => void;
  };
  inSel: boolean;
  isMobile: boolean;
  labelled: boolean;
  laneW: number;
  msaLine: boolean;
  onContextMenu: ReturnType<typeof useVerbs>["openContextMenu"];
  onReorder:
    | ((family: LaneFamily, lane: string, target: string) => void)
    | undefined;
  onVideoArm: ((id: string) => void) | undefined;
  onVideoDragMove: ReturnType<typeof useClipDrag>["onVideoDragMove"];
  onVideoEdit: ((trackId: string, edits: VideoEdit[]) => void) | undefined;
  onVideoToggle: ((id: string, control: "mute" | "solo") => void) | undefined;
  pictureOff: (t: WebVideoTrack) => boolean;
  ppb: number;
  ri: number;
  row: { kind: "video"; track: WebVideoTrack };
  rowDrag: { family: LaneFamily; lane: string; over: string | null } | null;
  rowH: number;
  rowNear: (ri: number, h: number) => boolean;
  selBox: ReturnType<typeof useTimelineStatus>["selBox"];
  selSlice: (b: { beatLo: number; beatHi: number }) => JSX.Element;
  setOpenTimeline: Dispatch<SetStateAction<string | null>>;
  shownTimeline: WebTimeline | null;
  toBeats: (s: number) => number;
  twoLine: boolean;
  vdrag: ReturnType<typeof useClipDrag>["vdrag"];
  videoArmed: string | null | undefined;
  videoRecording: boolean | undefined;
  vt: WebVideoTrack;
  x: (beat: number) => number;
  xNear: (left: number, w: number) => boolean;
}

export function VideoRow(d: VideoRowDeps) {
  const {
    GUTTER,
    beginVideoDrag,
    bps,
    cancelVideoDrag,
    clipWin,
    commitVideoDrag,
    dropAt,
    dropMark,
    expanded,
    gutterProps,
    inSel,
    isMobile,
    labelled,
    laneW,
    msaLine,
    onContextMenu,
    onReorder,
    onVideoArm,
    onVideoDragMove,
    onVideoEdit,
    onVideoToggle,
    pictureOff,
    ppb,
    ri,
    row,
    rowDrag,
    rowH,
    rowNear,
    selBox,
    selSlice,
    setOpenTimeline,
    shownTimeline,
    toBeats,
    twoLine,
    vdrag,
    videoArmed,
    videoRecording,
    vt,
    x,
    xNear,
  } = d;
  return (
    <div
      key={`video:${vt.id}`}
      data-sel-row={rowKey(row)}
      className={cn(
        "flex border-b border-(--k7-hairline-row)",
        // Dimmed == not on screen: hidden itself, or hidden because something else is soloed.
        pictureOff(vt) && "opacity-50",
        rowDrag?.lane === vt.id && "opacity-40",
        rowDrag?.over === vt.id && rowDrag.lane !== vt.id && DROP_ROW,
      )}
      style={{ height: rowH }}
    >
      <div
        style={{ width: GUTTER }}
        {...gutterProps(row)}
        onContextMenu={(e) => {
          e.preventDefault();
          onContextMenu?.(
            { kind: "picture-lane", lane: vt.id },
            e.clientX,
            e.clientY,
          );
        }}
        className={cn(
          "flex shrink-0 cursor-pointer select-none border-r border-hairline",
          msaLine
            ? "flex-col justify-center gap-2 px-1"
            : twoLine
              ? "flex-col justify-center gap-px px-2"
              : "items-center gap-1 px-2",
          GUTTER_STICKY,
          onReorder && GRAB_ROW,
          inSel && "bg-primary/20",
          labelled && LABEL_SELECTED,
        )}
      >
        <span
          className={cn(
            "flex min-w-0 items-center gap-1",
            twoLine ? "flex-none" : "flex-1",
          )}
        >
          {vt.color && (
            <span
              className="size-2 shrink-0 rounded-sm"
              style={{ background: vt.color }}
            />
          )}
          <TrackIcon
            name={vt.name}
            video
            className="h-3.5 w-3.5 shrink-0 opacity-70"
          />
          <span
            className="flex-1 truncate"
            title={
              vt.shapes.length
                ? m["tl.shapeLaneTitle"]({ name: vt.name })
                : m["tl.videoLaneTitle"]({ name: vt.name })
            }
          >
            {trackLabel(vt.name)}
          </span>
        </span>
        {/* [m]ute and [s]olo, the audio lane's two, meaning HIDDEN and hides-the-rest; ARM records the camera in the BROWSER, so a lane drawing shapes gets none. */}
        {!shownTimeline && (msaLine || !isMobile) && (
          <div
            className={cn(
              "flex items-center",
              msaLine
                ? "w-full gap-0.5"
                : twoLine
                  ? "shrink-0 gap-0.5"
                  : "shrink-0 gap-1",
            )}
          >
            {onVideoToggle &&
              (["mute", "solo"] as const).map((control) => (
                <LaneToggle
                  key={control}
                  kind={control}
                  on={vt[control]}
                  title={controlLabel(control, vt.name)}
                  ariaLabel={controlLabel(control, vt.name)}
                  touch={msaLine}
                  onToggle={() => onVideoToggle(vt.id, control)}
                />
              ))}
            {onVideoArm && !vt.shapes.length && (
              <LaneToggle
                kind="arm"
                on={videoArmed === vt.id}
                pulse={videoRecording}
                title={m["tl.armVideoTitle"]({ name: vt.name })}
                ariaLabel={controlLabel("arm", vt.name)}
                touch={msaLine}
                onToggle={() => onVideoArm(vt.id)}
              />
            )}
          </div>
        )}
        {!shownTimeline && isMobile && !msaLine && (
          <LaneChip
            mute={vt.mute}
            solo={vt.solo}
            arm={videoArmed === vt.id}
            title={m["tl.laneChip"]({ name: vt.name })}
            onOpen={(cx, cy) =>
              onContextMenu?.({ kind: "picture-lane", lane: vt.id }, cx, cy)
            }
          />
        )}
      </div>
      <div
        // Hit-tested by a file drop, as data-lane-track is: a lane drawing shapes holds no placements, so it takes none.
        data-lane-video={vt.shapes.length ? undefined : vt.id}
        className={cn(
          "relative overflow-hidden",
          dropAt?.lane === vt.id && DROP_LANE,
          // Armed red, the whole lane, exactly as an armed audio lane reads.
          videoArmed === vt.id && "bg-arm/25",
          UNDER_NAMES,
        )}
        style={{ width: laneW }}
      >
        {/* A placed timeline's shots: edited in that timeline, opened by a double-click (song/docs/timelines.md). */}
        {vt.clips.map((c) =>
          c.timeline ? (
            <PlacedShot
              key={`${c.timeline}@${c.start}:${c.id}`}
              clip={c}
              left={x(c.start * bps)}
              width={Math.max(MIN_EVENT_PX, c.length * bps * ppb)}
              onOpen={setOpenTimeline}
            />
          ) : null,
        )}
        {ownShots(vt).clips.map((c, i) => {
          // The one being dragged draws where the pointer says — the ghost the commit then makes true.
          const live =
            vdrag && vdrag.trackId === vt.id && vdrag.index === i
              ? vdrag
              : null;
          const start = live ? live.start : c.start;
          const length = live ? live.length : c.length;
          // An ACTIVATION says WHEN this lane is on and names no source (docs/shapes.md).
          const activation = !c.id;
          // Length 0 runs to the end of an unmeasured source (an activation's, to the next one), so it draws provisional: dashed and amber.
          const provisional = length <= 0;
          // A retimed shot says so, since nothing else on the strip would: ×0.5, a freeze, a reverse.
          const pace =
            c.speed === undefined
              ? ""
              : c.speed === 0
                ? " · freeze"
                : ` ×${c.speed}`;
          // A source no browser decodes, with no copy yet: it is being converted (or cannot be), and is black until it is.
          const converting =
            !activation && !c.optimized && !c.still && NEEDS_COPY.test(c.src);
          const label = activation
            ? "on"
            : `${c.name || c.id}${pace}${converting ? ` · ${m["tl.converting"]()}` : ""}`;
          const w = Math.max(
            ppb,
            toBeats(provisional ? videoNatural() : length) * ppb,
          );
          // Off screen and not in hand: nothing to draw — see ClipWindow.
          if (!live && !(rowNear(ri, rowH) && xNear(x(toBeats(start)), w)))
            return null;
          // A head trim moves the source in-point with the shot's start, so the strip follows the hand.
          const from =
            live?.mode === "in"
              ? c.sourceFrom + (live.start - c.start) * (c.speed ?? 1)
              : c.sourceFrom;
          const frames =
            expanded && !activation && !converting && !c.captions
              ? mediaUrl(c.proxy ?? c.optimized ?? c.src)
              : null;
          return (
            <div
              // By placement, not by ref: one source may be placed twice, and the file keys its placements by ref too (videoTrackFile.ts).
              key={`${c.id}:${i}`}
              onPointerDown={(e) =>
                beginVideoDrag(e, ownShots(vt), c, i, "move")
              }
              onPointerMove={onVideoDragMove}
              onPointerUp={commitVideoDrag}
              onPointerCancel={cancelVideoDrag}
              onContextMenu={(e) => {
                // The shot's own start, not the pointer's: that is what the `picture …` verbs address it by.
                e.preventDefault();
                e.stopPropagation();
                onContextMenu?.(
                  {
                    kind: "picture-shot",
                    lane: vt.id,
                    at: String(c.start),
                    name: label,
                  },
                  e.clientX,
                  e.clientY,
                );
              }}
              className={cn(
                "absolute inset-y-0.5 flex gap-0.5 overflow-hidden rounded-sm px-1 text-[10px] text-white",
                // Expanded: the name on top and the frames under it, as an audio clip's waveform sits.
                frames ? "items-start" : "items-center",
                onVideoEdit ? "cursor-grab" : "",
                provisional
                  ? "border border-dashed border-warn bg-warn/50"
                  : "bg-(--k7-picture-fill)",
                live?.pending && "opacity-60",
              )}
              style={{ left: x(toBeats(start)), width: w }}
              title={
                activation
                  ? provisional
                    ? m["tl.shotUntilNext"]({ label, start })
                    : m["tl.shotFor"]({ label, length, start })
                  : provisional
                    ? m["tl.videoToEnd"]({
                        label,
                        start,
                        from: c.sourceFrom,
                      })
                    : m["tl.videoFor"]({
                        label,
                        length,
                        start,
                        from: c.sourceFrom,
                      })
              }
            >
              <TrackIcon
                name={c.name}
                video
                className="h-2.5 w-2.5 shrink-0 opacity-80"
              />
              <span className="truncate">{label}</span>
              {frames && (
                <div
                  className="absolute inset-x-0 bottom-0"
                  style={{ top: SHOT_LABEL_H }}
                >
                  <ShotFrames
                    url={frames}
                    still={!!c.still}
                    sourceFrom={from}
                    speed={c.speed}
                    pxPerSec={bps * ppb}
                    width={w}
                    height={rowH - 4 - SHOT_LABEL_H}
                    winLeft={clipWin.x0 - x(toBeats(start))}
                    winRight={clipWin.x1 - x(toBeats(start))}
                  />
                </div>
              )}
              {/* The two trim handles, wider than they look: a 6px target is a miss, and a miss lands on the body's own drag. */}
              {onVideoEdit && (
                <>
                  <span
                    onPointerDown={(e) =>
                      beginVideoDrag(e, ownShots(vt), c, i, "in")
                    }
                    className="absolute inset-y-0 left-0 w-2 cursor-ew-resize"
                  />
                  <span
                    onPointerDown={(e) =>
                      beginVideoDrag(e, ownShots(vt), c, i, "out")
                    }
                    className="absolute inset-y-0 right-0 w-2 cursor-ew-resize"
                  />
                </>
              )}
            </div>
          );
        })}
        {inSel && selBox && selSlice(selBox)}
        {dropMark(vt.id)}
      </div>
    </div>
  );
}
