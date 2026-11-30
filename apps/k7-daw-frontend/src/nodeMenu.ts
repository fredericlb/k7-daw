// nodeMenu.ts — a lane's gutter menu: its module's other attribute sets, and its freeze, as rows the page can draw.
// A reader would get wrong that the rows are written here: Rust writes them with message keys, and `words` resolves them.

import { type NodeMenuTarget, nodeMenuItems } from "@studio/k7-wasm/menu";
import { type MenuItem, menuItem } from "./contextMenu";

export type { NodeMenuTarget };

/** A lane's gutter menu: its module's other attribute sets, and its freeze; this project's data rather than the catalogue. */
export const nodeMenu = (n: NodeMenuTarget): MenuItem[] =>
  nodeMenuItems(n).map(menuItem);
