// moveTo.ts — "Move to…", the finger's way to a drag between folders: a menu row asking for the destination, since
// an HTML drag never starts on a touch screen.

import type { TreeAction } from "@studio/ui/file-tree";
import { m } from "./paraglide/messages.js";
import type { FileNode } from "./types";

/** The folder `path` sits in, or `root` for an entry with no folder above it. */
export const parentOf = (path: string, root: string): string =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : root;

/** The menu row: it runs `move` unless the answer is where the entry already is, or inside the entry itself. */
export function moveToAction({
  root,
  when,
  move,
}: {
  root: string;
  when: NonNullable<TreeAction<FileNode>["when"]>;
  move: (path: string, toDir: string) => void;
}): TreeAction<FileNode> {
  return {
    key: "move-to",
    label: m["tree.moveTo"](),
    when,
    prompt: {
      initial: (t) => parentOf(t.path, root),
      submit: m["tree.move"](),
      hint: () => m["tree.moveHint"](),
    },
    run: (t, value) => {
      const to = value.replace(/\/+$/, "") || root;
      if (to === parentOf(t.path, root)) return;
      if (to === t.path || to.startsWith(`${t.path}/`)) return;
      move(t.path, to);
    },
  };
}
