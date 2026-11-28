// confirmRemoval.ts — the question before an engine's machine loses something: one press on a Remove
// button sends nothing until it is answered.

import { askConfirm } from "@studio/project-shell/ask";
import { m } from "../paraglide/messages.js";
import { type InstrumentRow, instrumentAction, sizeOf } from "./desktopEngine";

type Ask = typeof askConfirm;

export async function removeSlot(
  slot: { id: string; name: string },
  send: (cmd: string, arg: string) => void,
  ask: Ask = askConfirm,
): Promise<void> {
  const agreed = await ask({
    title: m["slots.removeTitle"]({ name: slot.name }),
    body: m["slots.removeBody"](),
    confirmLabel: m["slots.remove"](),
    danger: true,
  });
  if (agreed) send("slot.remove", slot.id);
}

/** The instrument row's one action: removing asks first; downloading, retrying and cancelling lose nothing. */
export async function pressInstrument(
  row: InstrumentRow,
  send: (cmd: string, name: string) => void,
  ask: Ask = askConfirm,
): Promise<void> {
  const action = instrumentAction(row);
  if (!action) return;
  if (action.label === "remove") {
    const agreed = await ask({
      title: m["engine.instrument.removeTitle"]({ name: row.label }),
      body: m["engine.instrument.removeBody"]({ size: sizeOf(row.bytes) }),
      confirmLabel: m["engine.instrument.remove"](),
      danger: true,
    });
    if (!agreed) return;
  }
  send(action.cmd, row.name);
}
