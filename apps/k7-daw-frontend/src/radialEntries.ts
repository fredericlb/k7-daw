// radialEntries.ts — a ring's slots as what the page draws: an icon, the words for the hub, and what a pick does.
// A reader would get wrong that the words are fixed: the hub reads the curated label, else the catalogue's sentence, else the row's name.

import type { Action, Cmd, Item, Leaf, Slot } from "@studio/k7-wasm/menu";
import { type MenuItem, menuItem } from "./contextMenu";
import { words } from "./menuWords";
import { m } from "./paraglide/messages.js";

/** What picking an entry does: run a row, write the bar, or ask the shell to copy or paste. */
export type RadialPick =
  | { kind: "item"; item: MenuItem }
  | { kind: "prompt"; line: string }
  | { kind: "action"; action: Action };

/** The icon of a fixed entry, or the name of a lucide icon to look up. */
export type RadialIcon =
  | { fixed: "prompt" | "copy" | "delete" | "paste" }
  | { name: string };

/** One drawn sector: absent (`null`) for a blank slot, which stays in the ring so nothing shifts. */
export interface Entry {
  icon: RadialIcon;
  /** What the hub reads while this entry is under the pointer or the focus. */
  text: string;
  /** The longer sentence for the status line. */
  hint: string;
  /** Why it does nothing here; set exactly when the entry is dimmed. */
  reason?: string;
  danger?: boolean;
  pick?: RadialPick;
  /** A group's second ring. */
  children?: (Entry | null)[];
}

function sentenceOf(item: Item): string {
  const mi = menuItem(item);
  return mi.sentence || mi.label;
}

function command(c: Cmd): Entry {
  const mi = menuItem(c.item);
  return {
    icon: { name: c.icon },
    text: c.label ? words(c.label) : sentenceOf(c.item),
    hint: mi.description,
    pick: { kind: "item", item: mi },
  };
}

const leaf = (l: Leaf): Entry | null =>
  l.kind === "command" ? command(l) : null;

/** The reason a copy or paste is dimmed: the host cannot, or this thing cannot. */
function noAction(action: Action, hostCan: boolean): string {
  if (!hostCan) return m["radial.noClipboard"]();
  return action === "copy" ? m["radial.noCopy"]() : m["radial.noPaste"]();
}

/** A slot as an entry; `hostCan` says whether this surface can drive the clipboard at all. */
export function entryOf(slot: Slot, hostCan: boolean): Entry | null {
  switch (slot.kind) {
    case "empty":
      return null;
    case "command":
      return command(slot);
    case "group":
      return {
        icon: { name: slot.icon },
        text: slot.label ? words(slot.label) : m["radial.more"](),
        hint: "",
        children: slot.children.map(leaf),
      };
    case "fixed": {
      const { id, enabled } = slot;
      if (id === "prompt")
        return {
          icon: { fixed: id },
          text: m["radial.prompt"](),
          hint: "",
          pick: { kind: "prompt", line: slot.line ?? "" },
        };
      if (id === "delete") {
        if (!slot.item)
          return {
            icon: { fixed: id },
            text: m["radial.delete"](),
            hint: "",
            reason: m["radial.noDelete"](),
            danger: true,
          };
        return {
          icon: { fixed: id },
          text: sentenceOf(slot.item),
          hint: menuItem(slot.item).description,
          danger: true,
          pick: { kind: "item", item: menuItem(slot.item) },
        };
      }
      const action = slot.action ?? (id === "copy" ? "copy" : "paste");
      const text = id === "copy" ? m["radial.copy"]() : m["radial.paste"]();
      if (!enabled || !hostCan)
        return {
          icon: { fixed: id },
          text,
          hint: "",
          reason: noAction(action, hostCan),
        };
      return {
        icon: { fixed: id },
        text,
        hint: "",
        pick: { kind: "action", action },
      };
    }
  }
}
