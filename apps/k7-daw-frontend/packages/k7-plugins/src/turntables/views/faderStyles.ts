// faderStyles.ts — the desk's faders drawn like k7's header fader: a rail, a cap, a notch at the one
// value worth finding by eye. The input stays a NATIVE range — keyboard, aria and the double-click
// reset come with it — made transparent, with only its thumb restyled; the rail and the notch are
// elements behind it. Both engines' thumb pseudo-elements are written, or Firefox draws none.
// Every class is spelled whole: Tailwind only generates what it finds written. See ../../../docs/turntables/mix.md.

/** The cap's long side, px: the travel insets the thumb by half of it at each end, and a notch has to know. */
const CAP_PX = 10;

/** Where a value sits on the travel, as the CENTRE of a thumb there rather than a plain fraction of the input. */
export const notchAt = (fraction: number): string =>
  `calc(${(fraction * 100).toFixed(3)}% + ${((0.5 - fraction) * CAP_PX).toFixed(2)}px)`;

/** The crossfader: horizontal, transparent, its cap tall and narrow. */
export const CROSSFADER_INPUT = [
  "relative h-full w-full cursor-ew-resize appearance-none bg-transparent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus disabled:cursor-default",
  "[&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[2px] [&::-webkit-slider-thumb]:bg-fg-1 [&::-webkit-slider-thumb]:shadow-[0_0_10px_1px] [&::-webkit-slider-thumb]:shadow-neon",
  "[&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-2.5 [&::-moz-range-thumb]:rounded-[2px] [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-fg-1 [&::-moz-range-thumb]:shadow-[0_0_10px_1px] [&::-moz-range-thumb]:shadow-neon",
].join(" ");

/** A channel fader: upright by writing mode, transparent, its cap wide and short. */
export const CHANNEL_INPUT = [
  "relative h-full w-4 cursor-ns-resize appearance-none bg-transparent [direction:rtl] [writing-mode:vertical-lr] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus disabled:cursor-default",
  "[&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[2px] [&::-webkit-slider-thumb]:bg-fg-1 [&::-webkit-slider-thumb]:shadow-[0_0_10px_1px] [&::-webkit-slider-thumb]:shadow-neon",
  "[&::-moz-range-thumb]:h-2.5 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-[2px] [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-fg-1 [&::-moz-range-thumb]:shadow-[0_0_10px_1px] [&::-moz-range-thumb]:shadow-neon",
].join(" ");

/** …filling its box without a height of its own: a range's own would size a column that scrolls. */
export const CHANNEL_FILL = "absolute inset-y-0 left-1/2 -translate-x-1/2";

/** The rail behind a horizontal input. */
export const RAIL_H =
  "pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-linear-to-r from-neon-a via-fg-1/15 to-neon-b shadow-[0_0_12px_-2px] shadow-neon/70";

/** …and behind an upright one. */
export const RAIL_V =
  "pointer-events-none absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 rounded-full bg-neon/25 shadow-[0_0_8px_-1px] shadow-neon/60";
