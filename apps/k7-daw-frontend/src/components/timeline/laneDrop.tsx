// laneDrop.tsx — what a drag from outside does over the lanes: OS files, a resource or a timeline
// tab, where it would land and the mark drawn there. A plain function and not a hook: the pane
// calls it after its early return.

import type { DropLane } from "@studio/k7-wasm/intake";
import { beatsToPosition } from "@studio/k7-wasm/timecode";
import { nearestTick } from "@studio/ui-timeline/ticks";
import type { Dispatch, DragEvent, SetStateAction } from "react";
import {
  acceptsFileDrop,
  dragPayload,
  isTimelineDrag,
  resourceDragKind,
  resourceMime,
  TIMELINE_MIME,
} from "../../fileDrop";
import type { ResourceDropEvent } from "../../hooks/useTimelineDrop";
import { m } from "../../paraglide/messages.js";
import type { Row } from "../../rows";
import type { PaneCommands } from "../../state/paneCommands";
import type { useVerbs } from "../../state/shellStore";
import type { TimelineDropEvent } from "../../timelineDrop";

interface LaneDropDeps {
  bars: number[];
  beatLo: number;
  bps: number;
  cmds: Partial<PaneCommands>;
  dropAt: { lane: string; beat: number } | null;
  onDropFiles: ((d: TimelineDropEvent) => void) | undefined;
  onDropResource: ((d: ResourceDropEvent) => void) | undefined;
  ppb: number;
  readOnly: boolean;
  setDropAt: Dispatch<SetStateAction<{ lane: string; beat: number } | null>>;
  setStatus: ReturnType<typeof useVerbs>["setStatus"];
  tsDen: number;
  tsNum: number;
  visRows: Row[];
  x: (beat: number) => number;
}

export function laneDrop(d: LaneDropDeps) {
  const {
    bars,
    beatLo,
    bps,
    cmds,
    dropAt,
    onDropFiles,
    onDropResource,
    ppb,
    readOnly,
    setDropAt,
    setStatus,
    tsDen,
    tsNum,
    visRows,
    x,
  } = d;
  // --- dropping OS files on a lane (docs/timeline.md) -------------------------------

  /** The lanes a drop may walk down, in drawing order — a generated lane holds no file, a lane drawing shapes no placement. */
  const dropTargets = visRows.flatMap((r): DropLane[] =>
    r.kind === "track" && !r.track.generated
      ? [{ id: r.track.id, kind: "audio" }]
      : r.kind === "video" && !r.track.shapes.length
        ? [{ id: r.track.id, kind: "video" }]
        : [],
  );
  const dropping = !readOnly && !!onDropFiles;
  // A timeline TAB dropped on a lane is `event add` of that timeline there (TimelineSwitch.tsx).
  const placing = !readOnly && !!cmds.addEvent;
  /** A resource goes on a lane of its own kind: audio on one holding events, a video on a picture lane. */
  const takesResource = (lane: string, kind: "audio" | "video") =>
    !readOnly &&
    !!onDropResource &&
    dropTargets.some((d) => d.id === lane && d.kind === kind);
  /** The lane a timeline may go on: one holding events, never a picture lane. */
  const takesTimeline = (lane: string) =>
    dropTargets.some((d) => d.id === lane && d.kind === "audio");
  /** Where a file drag is over: the DOM says which lane, as it does for a clip drag, and the lane's own left edge says which beat. */
  const dropPointAt = (
    cx: number,
    cy: number,
  ): { lane: string; beat: number } | null => {
    const el = document
      .elementFromPoint(cx, cy)
      ?.closest?.("[data-lane-track],[data-lane-video]");
    const id =
      el?.getAttribute("data-lane-track") ??
      el?.getAttribute("data-lane-video");
    if (!el || !id) return null;
    const raw = Math.max(
      0,
      beatLo + (cx - el.getBoundingClientRect().left) / ppb,
    );
    // Snapped to the lines actually drawn, whichever unit the ruler is reading — the rule every gesture here follows.
    return { lane: id, beat: nearestTick(bars, raw) ?? raw };
  };
  /** Where the drop would land on this lane — a caret rather than a block, the material having no width until it is read. */
  const dropMark = (lane: string) =>
    dropAt?.lane === lane ? (
      <div
        className="pointer-events-none absolute inset-y-0 z-30 w-0.5 bg-primary"
        style={{ left: x(dropAt.beat) }}
      />
    ) : null;

  /** OS files: preventDefault is what ACCEPTS the drop — without it the browser silently refuses and then opens the file (fileDrop.ts). */
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    const payload = dragPayload(e);
    const tab = placing && isTimelineDrag(payload);
    const resource = onDropResource ? resourceDragKind(payload) : null;
    if (!tab && !resource && (!dropping || !acceptsFileDrop(payload))) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const at = dropPointAt(e.clientX, e.clientY);
    const spot =
      at &&
      ((tab && !takesTimeline(at.lane)) ||
        (resource && !takesResource(at.lane, resource)))
        ? null
        : at;
    // Returning the same object bails the update out: `dragover` fires per frame, and this component is not small.
    setDropAt((d) =>
      d?.lane === spot?.lane && d?.beat === spot?.beat ? d : spot,
    );
  };
  // `dragleave` also fires crossing into a child, so the mark comes down only when the pointer really left the pane.
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null))
      setDropAt(null);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    if (placing && isTimelineDrag(dragPayload(e))) {
      e.preventDefault();
      setDropAt(null);
      const id = e.dataTransfer.getData(TIMELINE_MIME);
      const spot = dropPointAt(e.clientX, e.clientY);
      if (!id) return;
      if (!spot || !takesTimeline(spot.lane)) {
        setStatus(m["status.timeline.dropOnLane"]());
        return;
      }
      cmds.addEvent?.(spot.lane, id, beatsToPosition(spot.beat, tsNum, tsDen));
      return;
    }
    const resource = onDropResource ? resourceDragKind(dragPayload(e)) : null;
    if (resource) {
      e.preventDefault();
      setDropAt(null);
      const spot = dropPointAt(e.clientX, e.clientY);
      let dragged: { id?: string; url?: string } = {};
      try {
        dragged = JSON.parse(e.dataTransfer.getData(resourceMime(resource)));
      } catch {}
      if (!dragged.id || !dragged.url) return;
      if (!spot || !takesResource(spot.lane, resource)) {
        setStatus(
          resource === "video"
            ? m["status.res.dropOnPicture"]()
            : m["status.timeline.dropOnLane"](),
        );
        return;
      }
      onDropResource?.({
        lane: spot.lane,
        kind: resource,
        id: dragged.id,
        url: dragged.url,
        tc: beatsToPosition(spot.beat, tsNum, tsDen),
        seconds: Math.round((spot.beat / bps) * 1000) / 1000,
      });
      return;
    }
    if (!dropping || !acceptsFileDrop(dragPayload(e))) return;
    e.preventDefault();
    setDropAt(null);
    const spot = dropPointAt(e.clientX, e.clientY);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    // A lane is what says WHERE the material goes, so a drop between rows is refused by name rather than guessed at.
    if (!spot) {
      setStatus(m["status.timeline.dropOnLane"]());
      return;
    }
    onDropFiles?.({
      lane: spot.lane,
      lanes: dropTargets,
      tc: beatsToPosition(spot.beat, tsNum, tsDen),
      seconds: Math.round((spot.beat / bps) * 1000) / 1000,
      files,
    });
  };

  return { dropMark, onDragOver, onDragLeave, onDrop };
}
