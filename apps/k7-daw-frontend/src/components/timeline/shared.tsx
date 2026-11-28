// shared.tsx — the arrangement's measures, class lists and the shapes of what is in hand: the caret, the
// selection, a picked event, a clip being moved and the zoom stack's entry. Used by TimelineTab and
// the hooks and rows split from it; nothing here holds state.

import type { PendingEdit } from "@studio/k7-wasm/edit";
import type { Task } from "@studio/k7-wasm/types";
import { buttonVariants } from "@studio/ui/button";
import { cn } from "@studio/ui/lib/utils";
import { GUTTER_DESKTOP } from "@studio/ui-timeline/lanes";
import { materialOf } from "../../clipInstances";
import { m } from "../../paraglide/messages.js";
import type { Row, RowKey } from "../../rows";
import type { WebClip, WebVideoTrack } from "../../types";

export const PX_PER_BEAT = 24;
/** How far the wheel zooms OUT past fit: the song shrinks to a sixteenth of the pane, leaving room to work after its end. */
export const MIN_ZOOM_OUT = 1 / 16;
// One empty list for "no tasks", so a timeline handed none does not get a new array every render.
// A timeline's view draws no picture lane — one array, so the memo over it holds.
export const NO_VIDEO: WebVideoTrack[] = [];
export const NO_TASKS: readonly Task[] = [];
/** The name column, 30% wider than the shared `GUTTER_DESKTOP`, since this one carries an arrow, two meters, an icon, a name and three toggles — ONE variable, or a click lands a column off (@studio/ui-timeline's lanes.ts). */
export const GUTTER_WIDE = Math.round(GUTTER_DESKTOP * 1.3);

// Extra lane height when EXPANDED, so a clip can draw its content. Groups stay ROW_H — they hold no clips.
export const EXPAND_EXTRA = 40;
// The name row an expanded shot keeps above its frames.
export const SHOT_LABEL_H = 14;
// Expand's movement, shared by the lanes and every line spanning them, so they travel as one.
export const NATURAL = 4;
/** How long Fit's flash lasts, ms. */
export const FLASH_MS = 1500;
/** Sources a browser does not decode as they are, shown as converting until an `optimized:` copy lands (song-video/docs/media.md). */
export const NEEDS_COPY = /\.(mov|mkv)$/i;

/** The part of the lanes that draws its clips, in px: lane x, rows' y — docs/timeline.md, "Only the clips near the screen are drawn". */
export type ClipWindow = { x0: number; x1: number; y0: number; y1: number };
export const WHOLE: ClipWindow = {
  x0: -Infinity,
  x1: Infinity,
  y0: -Infinity,
  y1: Infinity,
};
/** No command in flight: one shared empty list, so the lanes' memo inputs do not change for nothing. */
export const NO_PENDING: readonly PendingEdit[] = []; // beats drawn for a length-0 clip
export const DBLCLICK_MS = 500; // the longest gap the OS default lets a double-click have
// The lane something is about to land on — a clip drag's target lane, and an OS file drag's alike.
export const DROP_LANE = "bg-primary/10 outline outline-1 outline-primary/60";
// The row a dragged header would take the place of — the same outline the lane targets wear, one vocabulary.
export const DROP_ROW = "outline outline-1 -outline-offset-1 outline-primary";
// A header that can be dragged to another slot. `cursor-pointer` stays: the same press still selects the row.
export const GRAB_ROW = "cursor-grab active:cursor-grabbing";
// The corner's new-lane button, named because it is spelled twice: bare, and as a dropdown's trigger.
// 24 px in the 28 px ruler row: 2 px above and below.
export const NEW_TRACK_BTN = cn(
  buttonVariants({ variant: "ghost", size: "2xs" }),
  "bg-(--k7-track-btn-off)",
);
// How wide a pass must be before its loop mark also gets the glyph: the 8px icon needs its own width plus air.
export const MIN_LOOP_GLYPH_PX = 18;

// A track row as the CLIPBOARD reads it — both halves of `copy` go through it, and `event` carries the placement's own words (clipboard.ts).
/** A lane's M/S/A button, named for a screen reader in the reader's language. */
export const controlLabel = (control: "mute" | "solo" | "arm", name: string) =>
  control === "mute"
    ? m["tl.muteLane"]({ name })
    : control === "solo"
      ? m["tl.soloLane"]({ name })
      : m["tl.armLane"]({ name });

/** A clip's tooltip: what it is, how it plays, and the three gestures it answers. */
export function clipState(
  looping: boolean,
  stretched: boolean,
  unwarped: boolean,
  ghost: boolean,
  instances: number,
): string[] {
  const parts: string[] = [];
  if (looping) parts.push(m["tl.clipLooping"]());
  if (stretched)
    parts.push(unwarped ? m["tl.clipUnwarped"]() : m["tl.clipStretched"]());
  if (instances > 1)
    parts.push(
      ghost
        ? m["tl.clipInstanceOther"]({ count: instances })
        : m["tl.clipInstanceFirst"]({ count: instances }),
    );
  return parts;
}

export function clipTitle(c: WebClip, state: string[]): string {
  return `${[`${c.name} (${c.type})`, ...state].join(" · ")} — ${m["tl.clipHint"]()}`;
}

export const laneEvents = (r: Extract<Row, { kind: "track" }>) => ({
  events: r.track.clips.map((c) => ({
    ref: materialOf(c),
    start: c.start,
    event: c.event,
  })),
});

// A selected label wears the caret cell's fill + outline: it IS the caret, parked on the row instead of the lane.
export const LABEL_SELECTED =
  "bg-primary/25 outline outline-1 -outline-offset-1 outline-primary";

/** What holds the NAME COLUMN still while the lanes pan under it: `sticky left-0` on every cell, transparent, at z-30; the lanes clip themselves under it (docs/timeline.md). */
// The gap an event keeps from each of its own edges, so neighbours that touch stay apart.
export const EVENT_INSET = 1;
// The narrowest an event is drawn, still a block to grab: a beat wide covered the start of the next one.
export const MIN_EVENT_PX = 6;
export const GUTTER_STICKY = "sticky left-0 z-30";
/** A lane-space layer hides what has panned under the name column: --tl-clip is the scroller's scrollLeft. */
export const UNDER_NAMES = "[clip-path:inset(0_0_0_var(--tl-clip,0px))]";
/** The same for a layer whose lines overflow its box vertically (the playhead's head, a marker's glow). */
export const UNDER_NAMES_TALL =
  "[clip-path:inset(-64px_-8px_-64px_var(--tl-clip,0px))]";

// `beat: LABEL` puts the caret on the row's label — the only position a group or generated lane can take.
export const LABEL = -1;

// The lanes' grid layer is `Grid`, in Ruler.tsx beside the ticks it matches — its memo is documented there.

export interface Caret {
  row: RowKey; // identity, not an index — a lane added or removed renumbers the rows
  beat: number; // >= 0 a beat cell; LABEL the row's label
}

// The `v` selection: a vim-style anchor + head, both holding a real beat (a rectangle is a region of the lane).
export interface Cell {
  row: RowKey;
  beat: number;
}
export interface Selection {
  anchor: Cell;
  head: Cell;
  /** Set by CLICKS on events: they are the selection, drawn on the events themselves; copy and delete act on them alone. */
  clips?: Picked[];
}
/** A placement picked by a click, pinned by its lane and start since an id can sit at several beats. */
export interface Picked {
  trackId: string;
  start: number;
  length: number;
}
export const samePick = (a: Picked, trackId: string, start: number) =>
  a.trackId === trackId && Math.abs(a.start - start) < 1e-6;

// Move mode: a clip picked up with `m`, pinned by track + ORIGINAL start, nudged by the keys until enter commits.
export interface Move {
  trackId: string;
  clipId: string;
  origStart: number; // beats — where the ghost sits and the `from` timecode is read
  length: number; // beats (0 == natural) — the block/ghost width
  name: string;
  offset: number; // beats added to origStart; 0 the instant it's picked up
  // The lane it is over — only ever one whose wiring can take THIS event. The keyboard never changes it.
  toTrackId: string;
  // A pointer drag is live: it commits on release, and must not also be cancelled by the keymap's handlers.
  dragging?: boolean;
  // Released and written, waiting for the reload: the clip keeps drawing where it was DROPPED rather than snapping home for a round trip.
  pending?: boolean;
}

// One zoom: the beat range and the run of rows. Rows by identity, range against the FULL list — see docs/timeline.md.
export interface Viewport {
  beatStart: number;
  beatEnd: number; // inclusive
  rowFrom: RowKey;
  rowTo: RowKey;
}

// What the shell drives from the keymap (select / zoom / zoom out / reset) — the state stays here, with the rows.
