// deskRoom.ts — what the desk draws at the WIDTH it has: both decks or one at a time, and how a deck's
// rows wrap. Pure arithmetic beside deskLayout.ts (height). The one thing a reader gets wrong: `comfy` is
// the kit's `desk:` variant NEGATED (anything but a mouse on a large window), so the JS and the classes
// must name the same media query. See ../../docs/turntables/deskLayout.md.

/** The kit's `desk:` media query (packages/ui theme.css): where it matches, a control may be small. */
export const DESK_QUERY =
  "(pointer: fine) and (min-width: 821px) and (min-height: 521px)";

/** The smallest target a finger gets. */
export const TOUCH = 44;

/** A deck's own frame: its padding both sides, and its edge. */
const DECK_FRAME = 2 * 6 + 2;
/** What a deck keeps beside its centre column: the tempo fader, the strip, and their two gaps. */
export const DECK_SIDES = 56 + 8 + 64 + 8;
/** The mixer column between two decks, and what surrounds it: the row's padding and gaps. */
export const MIXER_WIDTH = 192;
const ROW_CHROME = 32 + 32;
/** The narrowest centre column that still holds four 44 px keys and their three gaps. */
const CENTRE_MIN = 4 * TOUCH + 3 * 4;
/** Below this the two decks cannot face each other without overlapping: one deck at a time. */
export const TWO_DECKS_MIN =
  2 * (DECK_FRAME + DECK_SIDES + CENTRE_MIN) + MIXER_WIDTH + ROW_CHROME;
/** Below this one deck cannot keep its columns either: its tempo, strip and stems go under the rest. */
export const STACK_UNDER = 480;

/** How the desk as a whole is arranged. */
export type DeskMode = "duo" | "tabs";

export const deskMode = (width: number): DeskMode =>
  width > 0 && width < TWO_DECKS_MIN ? "tabs" : "duo";

/** One deck's centre column, in px, for a desk `width` wide. */
export function centreWidth(width: number, mode: DeskMode): number {
  if (mode === "tabs") {
    const deck = width - 24 - DECK_FRAME;
    return width < STACK_UNDER ? deck : deck - DECK_SIDES;
  }
  const deck = Math.floor((width - ROW_CHROME - MIXER_WIDTH) / 2);
  return deck - DECK_FRAME - DECK_SIDES;
}

/** The most of `count` equal keys per row that each stay `min` wide, out of the shapes a hand reads. */
export function keyColumns(
  centre: number,
  shapes: readonly number[],
  min: number,
): number {
  const fits = shapes.find((n) => n * min + (n - 1) * 4 <= centre);
  return fits ?? shapes[shapes.length - 1];
}

/** The eight cues in one row, else two. */
export const CUE_SHAPES = [8, 4] as const;
/** The eleven loop keys in one row, else two, else three. */
export const LOOP_SHAPES = [11, 6, 4] as const;
