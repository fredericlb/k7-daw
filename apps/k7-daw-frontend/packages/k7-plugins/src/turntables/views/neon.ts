// neon.ts — the desk's lit looks as whole class strings, over the --k7-neon tokens (@studio/ui theme.css).
// `--k7-neon` is the colour of the nearest `data-deck`, so one string lights cyan on deck A and magenta on
// deck B. Written whole: Tailwind only generates what it finds written. See ../../../docs/turntables/neon.md.

/** A control that is ON: filled with the deck's colour, dark ink, glowing. */
export const LIT =
  "border-neon bg-neon text-neon-ink shadow-[0_0_14px] shadow-neon/70 hover:bg-neon hover:text-neon-ink";

/** A control at rest on a deck: a dim edge of its colour. */
export const UNLIT = "border border-neon/35 bg-row text-fg-1 hover:bg-on-fill";

/** A framed surface of a deck: edge and a faint halo inside and out. */
export const NEON_PANEL =
  "border border-neon/40 shadow-[0_0_18px_-4px,inset_0_0_24px_-14px] shadow-neon/45";

/** A glowing bar of the desk (the floating pills at the foot). */
export const NEON_BAR =
  "glass border-neon/40 shadow-[0_0_18px_-6px] shadow-neon/60";

/** A bar button: a finger's 44 px, the kit's 32 under a mouse. */
export const KEY_BUTTON =
  "h-11 min-w-11 shrink-0 px-3 desk:h-8 desk:min-w-0 desk:px-2";

/** The `data-deck` value of a deck's letter. */
export const deckAttr = (side: "A" | "B"): "a" | "b" =>
  side === "A" ? "a" : "b";
