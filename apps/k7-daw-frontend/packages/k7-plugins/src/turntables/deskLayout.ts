// deskLayout.ts — what one deck draws at the height it has been given. A pure function, because
// the decision is arithmetic and the arithmetic is the part worth testing: the view measures and
// applies it. The width's half of the answer is deskRoom.ts. See ../../docs/turntables/deskLayout.md.

import { CUE_SHAPES, keyColumns, LOOP_SHAPES, TOUCH } from "./deskRoom";

/** What a deck's column draws, given its height. All measurements in CSS pixels. */
export interface DeskLayout {
  /** The record's size — it is square. `0` is not drawn at all, the common state in a pane. */
  vinyl: number;
  /** The waveform's height. Never 0: it is the last thing to go, and it never goes. */
  waveform: number;
  /** Draw the line under the cues naming what is loaded? */
  title: boolean;
  /** …and the CHANNEL STRIP beside it, which has the same height to fit in. */
  strip: StripLayout;
  /** A finger's desk: every control is 44 px at least. */
  comfy: boolean;
  /** How many cues, and loop keys, share a row; and how tall one is. */
  cueColumns: number;
  loopColumns: number;
  cueKey: number;
  loopKey: number;
  /** How many stem knobs share a row beside the record. */
  stemColumns: 1 | 2;
  /** Tempo, stems and strip under the rest rather than beside it. */
  stacked: boolean;
}

/** The room a deck's width gives it; absent, the desk is a wide one under a mouse. */
export interface DeckRoom {
  /** The centre column's width. */
  centre: number;
  comfy: boolean;
  stacked: boolean;
}

/** The channel strip's sizes — nothing is DROPPED here, it SHRINKS. See ../docs/deskLayout.md. */
export interface StripLayout {
  /** One EQ knob's diameter. */
  knob: number;
  /** The filter's, drawn bigger: it is the one a hand throws. */
  filter: number;
  /** Show each knob's value under its label? */
  readout: boolean;
  /** The gap between the stacked knobs. */
  gap: number;
  /** Is every knob padded to a finger's target? */
  comfy?: boolean;
}

/** The waveform at the size it has always been, when there is room for the record above it. */
export const WAVE_BASE = 80;
/** How far the waveform may grow once the record is gone — capped, because it is read for its SHAPE. */
export const WAVE_MAX = 180;
/** The waveform of a stacked deck, whose column scrolls. */
export const WAVE_STACKED = 64;
/** Below this it is a line with a playhead on it, not something you can mix against. */
export const WAVE_MIN = 44;

/** The record at its full size — the `max-w-[22rem]` the vinyl is drawn against. */
export const VINYL_MAX = 352;
/** The smallest record worth drawing — below it, a coin: unreadable label, merged cue radii, no rotation. */
export const VINYL_MIN = 176;

/** The cue row, the LOOP row, and the title line under them, under a mouse; all from their own components. */
const CUES = 28;
const LOOP = 24;
const TITLE = 16;
/** The eight cues and the eleven loop keys, which wrap into rows. */
const CUE_COUNT = 8;
const LOOP_COUNT = 11;
/** Between two rows of keys. */
const KEY_GAP = 4;
/** The stem block's width, two knobs or one abreast, and the gap to the record. */
export const STEM_WIDTH: Record<1 | 2, number> = { 1: 56, 2: 128 };
const ROW_GAP = 8;
/** The button that opens the song browser where the record would be — `DeckPick`, `h-8`. */
export const PICK = 32;
/** `gap-3` between the stacked pieces. */
const GAP = 12;

/** A grid of `count` keys, `columns` abreast and `key` tall. */
export const rowsHeight = (
  count: number,
  columns: number,
  key: number,
): number => {
  const rows = Math.ceil(count / columns);
  return rows * key + (rows - 1) * KEY_GAP;
};

/** The two key grids' heights. */
export const cuesHeight = (l: Pick<DeskLayout, "cueColumns" | "cueKey">) =>
  rowsHeight(CUE_COUNT, l.cueColumns, l.cueKey);
export const loopHeight = (l: Pick<DeskLayout, "loopColumns" | "loopKey">) =>
  rowsHeight(LOOP_COUNT, l.loopColumns, l.loopKey);

/** How tall everything UNDER the waveform is: the cues, the loop row, the title when it is drawn,
 *  and the gaps that separate them — the leading one included.
 *
 * The MIDDLE column pads itself by exactly this, which is what lands the crossfader on the
 * waveform's own line rather than on the cue row's. Answered here because these four numbers are
 * this file's, and a copy of them in the view is a copy that goes stale in silence. */
export const underWave = (
  l: Pick<
    DeskLayout,
    "title" | "cueColumns" | "cueKey" | "loopColumns" | "loopKey"
  >,
): number =>
  GAP + cuesHeight(l) + GAP + loopHeight(l) + (l.title ? GAP + TITLE : 0);

/** The strip's sizes, largest first — a ladder and not a formula, since a knob is a DRAWN thing. */
const STRIP_STEPS: readonly StripLayout[] = [
  { knob: 36, filter: 44, readout: true, gap: 12 },
  { knob: 32, filter: 40, readout: true, gap: 8 },
  { knob: 28, filter: 34, readout: false, gap: 6 },
  { knob: 24, filter: 28, readout: false, gap: 4 },
  { knob: 20, filter: 24, readout: false, gap: 2 },
];

/** A knob and the text under it: the dial, `gap-0.5`, its label, and its value when shown; a finger's dial and label are one 44 px target. */
const knobBlock = (size: number, readout: boolean, comfy = false): number =>
  (comfy ? Math.max(TOUCH, size + 2 + 9) : size + 2 + 9) +
  (readout ? 2 + 12 : 0);

/** What a strip step needs, top to bottom: `py-2`, the TRIM, a rule, three EQ blocks, a rule, the
 *  filter, and — only when the set wires one — a third rule and the ECHO.
 *
 * The echo is a FLAG and not a constant because it is optional wiring: reserving its row on a set
 * that has none would cost every deck a rung of the ladder for a knob nobody draws. */
export const stripHeight = (s: StripLayout, echo = false): number =>
  16 +
  4 * knobBlock(s.knob, s.readout, s.comfy) +
  knobBlock(s.filter, s.readout, s.comfy) +
  (echo ? knobBlock(s.knob, false, s.comfy) + s.gap + 1 : 0) +
  // Six gaps between the seven stacked pieces, and the two rules that separate the three groups.
  6 * s.gap +
  2;

/** …and the STEM block at the same step: `py-2` and its four knobs, two abreast or one, borrowing the strip's ladder. */
export const stemStripHeight = (s: StripLayout, columns: 1 | 2 = 2): number => {
  const rows = 4 / columns;
  return 16 + rows * knobBlock(s.knob, s.readout, s.comfy) + (rows - 1) * s.gap;
};

/** How tall a deck's TOP row is: the record, or without one the browser's button beside the stem block. */
export const recordRow = (
  l: Pick<DeskLayout, "vinyl" | "strip"> &
    Partial<Pick<DeskLayout, "stemColumns" | "stacked" | "comfy">>,
  stems: boolean,
): number => {
  const block =
    stems && !l.stacked ? stemStripHeight(l.strip, l.stemColumns) : 0;
  const pick = l.comfy ? TOUCH : PICK;
  return l.vinyl > 0 ? Math.max(l.vinyl, block) : Math.max(pick, block);
};

/** The largest strip that fits in `height`, or the smallest when none does. */
export function stripLayout(
  height: number,
  echo = false,
  comfy = false,
): StripLayout {
  const h = Math.max(0, height);
  const steps = comfy ? STRIP_STEPS.map((s) => ({ ...s, comfy })) : STRIP_STEPS;
  return (
    steps.find((s) => stripHeight(s, echo) <= h) ?? steps[steps.length - 1]
  );
}

/** What to draw in a deck column `height` tall — the record goes first, the waveform never. See ../../docs/turntables/deskLayout.md. */
export function deskLayout(
  height: number,
  stems = false,
  /** Does either deck wire an echo? It costs the strip a row, so the ladder has to know. */
  echo = false,
  room?: DeckRoom,
): DeskLayout {
  const h = Math.max(0, height);
  const comfy = room?.comfy ?? false;
  const stacked = room?.stacked ?? false;
  // The strip is the same height's problem on its own ladder — the two columns share a box only; stacked, it has its own row.
  const strip = stripLayout(stacked ? Number.MAX_SAFE_INTEGER : h, echo, comfy);
  const centre = room?.centre ?? Number.MAX_SAFE_INTEGER;
  const keys = {
    comfy,
    stacked,
    cueColumns: keyColumns(centre, CUE_SHAPES, comfy ? TOUCH : 20),
    loopColumns: keyColumns(centre, LOOP_SHAPES, comfy ? TOUCH : 20),
    cueKey: comfy ? TOUCH : CUES,
    loopKey: comfy ? TOUCH : LOOP,
  };
  // Two stem knobs abreast only where a record still fits beside them.
  const stemColumns: 1 | 2 =
    stems && centre < STEM_WIDTH[2] + ROW_GAP + VINYL_MIN ? 1 : 2;
  const beside = stems && !stacked ? STEM_WIDTH[stemColumns] + ROW_GAP : 0;
  const base = { ...keys, strip, stemColumns };
  const cues = cuesHeight(keys);
  const loop = loopHeight(keys);
  // Stacked, the column scrolls to its tempo and strip: a short band and no record keep them near.
  if (stacked)
    return { ...base, vinyl: 0, waveform: WAVE_STACKED, title: true };

  // With the record: everything under it at its usual size — waveform, cues, loop, title, four gaps.
  const under = WAVE_BASE + cues + loop + TITLE + GAP * 4;
  const forVinyl = Math.min(h - under, centre - beside);
  if (forVinyl >= VINYL_MIN)
    return {
      ...base,
      vinyl: Math.min(forVinyl, VINYL_MAX),
      // The stem block sits BESIDE the record and costs no height — `deskLayout.test` holds that.
      waveform: WAVE_BASE,
      title: true,
    };

  // With no record, its row keeps the browser's button and the stem block, and the waveform pays for it.
  const block = recordRow({ ...base, vinyl: 0 }, stems) + GAP;

  // Without it, the waveform takes the space the record gave up — the whole point of dropping it.
  const withTitle = h - (cues + loop + TITLE + GAP * 3) - block;
  if (withTitle >= WAVE_MIN)
    return {
      ...base,
      vinyl: 0,
      waveform: Math.min(withTitle, WAVE_MAX),
      title: true,
    };

  // Tighter than that the title goes, and the waveform is FLOORED rather than allowed to vanish.
  // The loop row does NOT go with it: a desk that cannot loop is the thing this row was added for.
  const bare = h - (cues + loop + GAP * 2) - block;
  return {
    ...base,
    vinyl: 0,
    waveform: Math.max(WAVE_MIN, Math.min(bare, WAVE_MAX)),
    title: false,
  };
}
