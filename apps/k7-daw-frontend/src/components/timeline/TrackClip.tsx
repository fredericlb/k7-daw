// TrackClip.tsx — one clip on a sound lane: its block, label, contents, fades, resize edges and loop
// marks. A plain component, not memoised: its drags close over the pane's scale, which every drag
// frame rebuilds.

import { beatsToPosition } from "@studio/k7-wasm/timecode";
import {
  Ghost,
  Layers,
  Music,
  Repeat,
  Timer,
  TimerOff,
  Volume2,
} from "@studio/ui/icons";
import { cn } from "@studio/ui/lib/utils";
import { holdToArm } from "@studio/ui-timeline/hold";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { clipShownName } from "../../clipNames";
import { CLIP_NAME_WORDS } from "../../clipNameWords";
import type { MenuCtx } from "../../contextMenu";
import type { HistoryMark } from "../../historyMarks";
import type { EdgeResize, FadeDrag } from "../../hooks/useEdgeDrags";
import { m } from "../../paraglide/messages.js";
import type { WebClip, WebProject, WebTrack } from "../../types";
import { ClipActivity } from "../ClipActivity";
import { ClipContent } from "../ClipContent";
import {
  clipTitle,
  EVENT_INSET,
  MIN_EVENT_PX,
  type Move,
  NATURAL,
  type Selection,
  samePick,
} from "./shared";

// The name's own padding inside the block, in px; the time-drawn content steps out of it.
const NAME_PAD = 8;
// The time layer: the inset box grown back by EVENT_INSET on each side, so beat 0 is the event's start.
const ON_TIME = { left: -EVENT_INSET, right: -EVENT_INSET };

interface TrackClipDeps {
  beginClipDrag: (
    e: React.PointerEvent,
    track: WebTrack,
    c: WebProject["tracks"][0]["clips"][0],
  ) => void;
  c: WebClip;
  cancelClipDrag: () => void;
  clipUnderCaret: WebClip | null;
  commitFade: () => void;
  commitResize: () => void;
  drawStart: number;
  drawW: number;
  endClipDrag: () => void;
  envProject: {
    tempo: number;
    timeSigNumerator: number;
    timeSigDenominator: number;
  };
  expanded: boolean;
  fade: FadeDrag | null;
  flash: string | null;
  ghost: boolean;
  i: number;
  kin: boolean;
  laneName: (token: string) => string;
  loopGlyphs: boolean;
  loopMarks: number[];
  mark: HistoryMark | null;
  move: Move | null;
  moving: boolean;
  onClipDragMove: (e: React.PointerEvent) => void;
  onContextMenu: (ctx: MenuCtx, x: number, y: number) => void;
  onFadeMove: (e: React.PointerEvent) => void;
  onResizeMove: (e: React.PointerEvent) => void;
  openClip: (e: React.MouseEvent, c: WebClip, track: string) => void;
  openFrozenNotes: (e: React.MouseEvent, track: WebTrack, c: WebClip) => void;
  ppb: number;
  proj: WebProject;
  readOnly: boolean;
  resizing: boolean;
  sel: Selection | null;
  selRange: { tracks: string; from: string; to: string } | null;
  setFade: Dispatch<SetStateAction<FadeDrag | null>>;
  setOpenTimeline: Dispatch<SetStateAction<string | null>>;
  setResize: Dispatch<SetStateAction<EdgeResize | null>>;
  splitAt: number | undefined;
  state: string[];
  stretched: boolean;
  t: WebTrack;
  unitRef: RefObject<number>;
  unwarped: boolean;
  x: (beat: number) => number;
}

export function TrackClip(d: TrackClipDeps) {
  const {
    beginClipDrag,
    c,
    cancelClipDrag,
    clipUnderCaret,
    commitFade,
    commitResize,
    drawStart,
    drawW,
    endClipDrag,
    envProject,
    expanded,
    fade,
    flash,
    ghost,
    i,
    kin,
    laneName,
    loopGlyphs,
    loopMarks,
    mark,
    move,
    moving,
    onClipDragMove,
    onContextMenu,
    onFadeMove,
    onResizeMove,
    openClip,
    openFrozenNotes,
    ppb,
    proj,
    readOnly,
    resizing,
    sel,
    selRange,
    setFade,
    setOpenTimeline,
    setResize,
    splitAt,
    state,
    stretched,
    t,
    unitRef,
    unwarped,
    x,
  } = d;
  return (
    <div
      // A track may place the same clip ref twice, so the id alone collides — key by placement, id + index.
      key={`${c.id}-${i}`}
      title={clipTitle(c, state)}
      role="group"
      aria-label={`${c.name} (${c.type})`}
      aria-description={state.join(" · ") || undefined}
      // Drag to move: along the lane, or onto one holding the same material. Nothing is written until release.
      onPointerDown={(e) => beginClipDrag(e, t, c)}
      onPointerMove={onClipDragMove}
      onPointerUp={endClipDrag}
      onPointerCancel={cancelClipDrag}
      // A double-click opens the clip; a RENDER opens the notes it was made from, the authored MIDI clip under the pointer (docs/timeline.md).
      onDoubleClick={(e) => {
        // A timeline event opens its timeline, in this pane (timelineView.ts).
        if (c.timeline) {
          e.stopPropagation();
          setOpenTimeline(c.timeline.ref);
        } else if (c.frozen && t.frozenMaterial) openFrozenNotes(e, t, c);
        else openClip(e, c, t.id);
      }}
      // Right-click an event → the PLACEMENT's commands; stop the event so the lane's track menu doesn't also fire.
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenu?.(
          {
            kind: "clip",
            id: c.id,
            // Where this placement SITS, so the menu can offer `event remove` — the same pair the move drag commits with.
            track: t.id,
            tc: beatsToPosition(
              c.start,
              proj.timeSigNumerator,
              proj.timeSigDenominator,
            ),
            // …and the RECTANGLE, when one is drawn: a range verb takes a span, and the placement only says where it starts.
            sel: selRange ?? undefined,
          },
          e.clientX,
          e.clientY,
        );
      }}
      className={cn(
        // `isolate` keeps the activity layer's -z-10 inside this block; `group` is what the name reads.
        "group absolute top-1 flex h-[calc(100%-8px)] cursor-grab overflow-hidden rounded-[4px] font-mono text-[11px] active:cursor-grabbing isolate select-none [-webkit-touch-callout:none]",
        // Disabled: still placed, still readable, plainly off — an event you cannot see is a deleted one.
        c.disabled &&
          "opacity-40 saturate-0 outline-dashed outline-1 outline-fg-2",
        // A SIBLING of the one under the caret: light on purpose, so it does not compete with the clip you picked.
        kin &&
          "outline outline-1 -outline-offset-1 outline-primary/60 brightness-110",
        // Expanded: name on top, content filling the rest. Collapsed: the name centred in the short block as before.
        expanded ? "flex-col" : "items-center",
        // Touched by the hovered History row, matched on the MATERIAL its file names.
        mark?.clips.has(c.name) && "outline outline-2 outline-warn",
        // A TIMELINE placed whole: dashed, its length fixed and its content drawn inside.
        c.timeline &&
          "outline-dashed outline-1 -outline-offset-1 outline-fg-1/50",
        // The clip Fit just framed: ringed a moment, so the eye finds it.
        (flash === `${t.id}/${c.id}` || flash === `/${c.id}`) &&
          "z-10 animate-pulse outline outline-2 outline-primary",
        // A PICKED event: the selection is drawn on the event itself.
        sel?.clips?.some((p) => samePick(p, t.id, c.start)) &&
          "z-10 outline outline-2 -outline-offset-2 outline-primary brightness-125",
        // The clip in hand: ring it and lift it over its ghost.
        (moving || resizing) && "z-10 outline outline-2 outline-primary",
        // …and while DRAGGING let the pointer through, or laneAtPoint would always answer "the lane I started on".
        moving && move?.dragging && "pointer-events-none",
      )}
      // 1 px of air on each side: two events that touch read as two, not as one over the other.
      style={{
        left: x(drawStart) + EVENT_INSET,
        width: Math.max(MIN_EVENT_PX, drawW) - 2 * EVENT_INSET,
        paddingInline: NAME_PAD,
      }}
    >
      {/* Everything drawn against TIME sits in this layer, which spans the event's true extent rather than its inset box. */}
      <div className="pointer-events-none absolute inset-y-0" style={ON_TIME}>
        {/* The fill, with the content's activity running through it: 50% opaque where quiet, 100% where loud (docs/timeline.md). */}
        {/* A COMPED event is one block, its pieces' activity laid where each plays (song docs/takes.md). */}
        {/* …and so is a TIMELINE event, its clips laid where each plays (song docs/timelines.md). */}
        {c.pieces || c.timeline ? (
          (c.pieces ?? c.timeline?.clips ?? []).map((p) => (
            <div
              key={p.id}
              className="absolute inset-y-0 -z-10"
              style={{
                left: (p.start - c.start) * ppb,
                width: Math.max(1, (p.length > 0 ? p.length : NATURAL) * ppb),
              }}
            >
              <ClipActivity
                clip={p}
                spanBeats={p.length > 0 ? p.length : NATURAL}
                color={t.color || undefined}
                project={envProject}
                pending={resizing}
              />
            </div>
          ))
        ) : (
          <ClipActivity
            clip={c}
            spanBeats={c.length > 0 ? c.length : NATURAL}
            color={t.color || undefined}
            project={envProject}
            pending={resizing}
          />
        )}
        {/* Where the material STARTS OVER, one rule per pass: `placedRepeats`, since this axis begins at the event's left edge (clipLoop.ts). */}
        {loopMarks
          .filter((b) => b * ppb < drawW)
          .map((b) => (
            <div
              key={b}
              className="pointer-events-none absolute inset-y-0 w-px bg-white/30"
              style={{ left: b * ppb }}
            >
              {/* Only when a pass is wide enough to hold it — below that the glyphs touch and read as a dotted smear. */}
              {loopGlyphs && (
                <Repeat className="-translate-x-1/2 -translate-y-1/2 absolute top-1/2 left-1/2 h-2 w-2 text-white/75" />
              )}
            </div>
          ))}
      </div>
      {/* The FADES as two wedges, `pointer-events-none` since the corner handle is what you grab; `fadeOf` keeps them live mid-drag (docs/timeline.md). */}
      {(["fadeIn", "fadeOut"] as const).map((which) => {
        const live =
          fade?.clipId === c.id && fade.trackId === t.id && fade.which === which
            ? fade.len
            : undefined;
        const len = live ?? (which === "fadeIn" ? c.fadeIn : c.fadeOut) ?? 0;
        if (len <= 0) return null;
        const w = Math.min(drawW, len * ppb);
        return (
          <div
            key={which}
            className={cn(
              "pointer-events-none absolute inset-y-0 bg-black/45",
              which === "fadeIn" ? "left-0" : "right-0",
            )}
            style={{
              width: w,
              // The wedge itself: a fade-in is dark at the head and clear by its end, a fade-out the mirror.
              clipPath:
                which === "fadeIn"
                  ? "polygon(0 0, 100% 100%, 0 100%)"
                  : "polygon(100% 0, 100% 100%, 0 100%)",
            }}
          />
        );
      })}
      {/* …and the two corner handles that drag them, at the TOP corners so they never share a pixel with the resize strips. */}
      {!readOnly &&
        !c.timeline &&
        (["fadeIn", "fadeOut"] as const).map((which) => {
          const len = (which === "fadeIn" ? c.fadeIn : c.fadeOut) ?? 0;
          return (
            <div
              key={`h-${which}`}
              className={cn(
                "absolute top-0 z-30 h-2 w-2 cursor-ew-resize rounded-sm after:absolute after:-inset-2 after:content-['']",
                which === "fadeIn" ? "left-0" : "right-0",
                // Visible once there is a fade; otherwise on hover, the same disclosure the edge handles use.
                len > 0
                  ? "bg-white/60"
                  : c === clipUnderCaret
                    ? "bg-white/25"
                    : "bg-white/0 group-hover:bg-white/35",
              )}
              title={
                which === "fadeIn"
                  ? m["timeline.fadeInHint"]()
                  : m["timeline.fadeOutHint"]()
              }
              onPointerDown={(e) => {
                e.stopPropagation();
                const el = e.currentTarget as HTMLElement;
                const pointerId = e.pointerId;
                const x0 = e.clientX;
                holdToArm(
                  e,
                  {
                    arm: () => {
                      el.setPointerCapture(pointerId);
                      setFade({
                        trackId: t.id,
                        clipId: c.id,
                        which,
                        start: c.start,
                        span: c.length > 0 ? c.length : NATURAL,
                        orig: len,
                        len,
                        x: x0,
                        ppb,
                      });
                    },
                  },
                  el,
                );
              }}
              onPointerMove={onFadeMove}
              onPointerUp={commitFade}
              onPointerCancel={() => setFade(null)}
            />
          );
        })}
      {/* Edge handles, narrow strips INSIDE the block's own ends, and absent rather than inert on a read-only document. */}
      {/* None on a timeline event: its length is its timeline's, fixed. */}
      {!readOnly &&
        !c.timeline &&
        (["start", "end"] as const).map((edge) => (
          <div
            key={edge}
            className={cn(
              "absolute inset-y-0 z-20 w-1.5 cursor-ew-resize after:absolute after:inset-y-0 after:-inset-x-2 after:content-['']",
              edge === "start" ? "left-0" : "right-0",
              // The selected clip shows a faint grip, since a finger or a pen never hovers.
              c === clipUnderCaret ? "bg-primary/30" : "hover:bg-primary/60",
            )}
            onPointerDown={(e) => {
              // Stop it here or the clip's own move drag starts too.
              e.stopPropagation();
              e.preventDefault();
              const el = e.currentTarget as HTMLElement;
              const pointerId = e.pointerId;
              const x0 = e.clientX;
              const end = c.start + (c.length > 0 ? c.length : NATURAL);
              holdToArm(
                e,
                {
                  arm: () => {
                    el.setPointerCapture?.(pointerId);
                    setResize({
                      trackId: t.id,
                      clipId: c.id,
                      edge,
                      origStart: c.start,
                      origEnd: end,
                      start: c.start,
                      end,
                      x: x0,
                      ppb,
                      unit: unitRef.current,
                    });
                  },
                },
                el,
              );
            }}
            onPointerMove={onResizeMove}
            onPointerUp={commitResize}
            onPointerCancel={() => setResize(null)}
            title={edge === "start" ? m["tl.dragStart"]() : m["tl.dragEnd"]()}
          />
        ))}
      {/* A split sent and not yet answered: the cut drawn where the two halves will meet. */}
      {splitAt !== undefined && splitAt > c.start && (
        <div
          className="pointer-events-none absolute inset-y-0 z-10 w-px bg-fg-1/80"
          style={{
            left: (splitAt - drawStart) * ppb,
          }}
        />
      )}
      <div className="flex items-center gap-0.5 leading-tight">
        {/* Kind at a glance: a note for MIDI/sequence clips, a speaker for audio. */}
        {c.type === "midi" ? (
          <Music className="h-2.5 w-2.5 shrink-0 opacity-80" />
        ) : (
          <Volume2 className="h-2.5 w-2.5 shrink-0 opacity-80" />
        )}
        {/* A COMPED event: several takes heard as one, opened in the clip panel's takes mode. */}
        {c.pieces && <Layers className="h-2.5 w-2.5 shrink-0 opacity-80" />}
        {/* A RETURN of material heard earlier, drawn on every placement but the first (docs/timeline.md). */}
        {ghost && <Ghost className="h-2.5 w-2.5 shrink-0 opacity-80" />}
        {/* No loop badge here: the marks down the block say the same thing and say WHERE. */}
        {stretched &&
          (unwarped ? (
            <TimerOff className="h-2.5 w-2.5 shrink-0 opacity-80" />
          ) : (
            <Timer className="h-2.5 w-2.5 shrink-0 opacity-80" />
          ))}
        {/* The name a musician knows it by, always at full strength; the id stays the tooltip's (docs/timeline.md). */}
        <span className="truncate">
          {clipShownName(
            c.name || c.id,
            laneName,
            CLIP_NAME_WORDS,
            laneName(t.id),
          )}
        </span>
      </div>
      {/* The clip's waveform or mini piano-roll, only when there is room; `relative` anchors ClipContent's absolute fill. */}
      {expanded && (
        <div
          className="relative mt-0.5 min-h-0 flex-1"
          style={{ marginInline: -(NAME_PAD + EVENT_INSET) }}
        >
          {c.pieces || c.timeline ? (
            (c.pieces ?? c.timeline?.clips ?? []).map((p) => (
              <div
                key={p.id}
                className="absolute inset-y-0"
                style={{
                  left: (p.start - c.start) * ppb,
                  width: Math.max(1, (p.length > 0 ? p.length : NATURAL) * ppb),
                }}
              >
                <ClipContent
                  clip={p}
                  spanBeats={p.length > 0 ? p.length : NATURAL}
                  project={envProject}
                />
              </div>
            ))
          ) : (
            <ClipContent
              clip={c}
              spanBeats={c.length > 0 ? c.length : NATURAL}
              project={envProject}
              overlay={c.frozen ? t.frozenMaterial : undefined}
            />
          )}
        </div>
      )}
    </div>
  );
}
