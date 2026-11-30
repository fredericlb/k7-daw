// contextMenu.ts — a menu row as the page reads it: every entry is a command line, derived from the catalogue by Rust.
// A reader would get wrong where the words come from: Rust gives message keys, and `words` gives them the app's language.

import type { Item, MenuCtx } from "@studio/k7-wasm/menu";
import { words } from "./menuWords";

// A module the ENGINE provides has no file anywhere, and the `@engine/` prefix is exactly what says so.
export { withAmbient } from "@studio/k7-wasm/menu";
export type { MenuCtx };

/** A displayable menu item: what the command is CALLED, what it does, and the line it stands for; `complete` says the host RUNS it. */
export interface MenuItem {
  /** The command's NAME, minus the word that names the thing you clicked; the row's text when it has no `sentence`. */
  label: string;
  /** What it DOES, as one sentence in the language being read: put in the STATUS BAR rather than drawn in the row. */
  description: string;
  command: string;
  complete: boolean;
  /** Ask before running it: the catalogue's `confirm:`, for the few that destroy more than Ctrl+Z is trusted with. */
  confirm?: boolean;
  /** The VERB this entry stands for, without the entity it was built for and untranslated: what the catalogue is keyed by. */
  verb: string;
  /** What the ROW reads: the catalogue's `readable` in the language being read, the label then shown beside it as the verb. */
  sentence?: string;
}

/** A row as the page reads it: Rust's `Item` with its words resolved in the app's language. */
export const menuItem = (i: Item): MenuItem => ({
  label: words(i.label),
  description: words(i.description),
  command: i.command,
  complete: i.complete,
  ...(i.confirm ? { confirm: true } : {}),
  verb: i.verb,
  ...(i.sentence ? { sentence: i.sentence } : {}),
});
