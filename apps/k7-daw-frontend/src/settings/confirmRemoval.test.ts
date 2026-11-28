// Nothing is removed until the question is answered yes; the actions that lose nothing ask none.

import { describe, expect, it, vi } from "vitest";
import { pressInstrument, removeSlot } from "./confirmRemoval";
import type { InstrumentRow } from "./desktopEngine";

const row: InstrumentRow = {
  name: "piano",
  label: "Piano",
  bytes: 1e9,
  installed: true,
  wanted: true,
  phase: null,
  received: 0,
  error: null,
};

describe("a removal", () => {
  it("of a slot sends nothing when refused, and the removal when agreed", async () => {
    const send = vi.fn();
    const slot = { id: "s1", name: "Live" };
    await removeSlot(slot, send, async () => false);
    expect(send).not.toHaveBeenCalled();
    await removeSlot(slot, send, async () => true);
    expect(send).toHaveBeenCalledWith("slot.remove", "s1");
  });

  it("of an instrument asks first", async () => {
    const send = vi.fn();
    const ask = vi.fn(async () => false);
    await pressInstrument(row, send, ask);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("is not what a download is: that one goes at once", async () => {
    const send = vi.fn();
    const ask = vi.fn(async () => false);
    await pressInstrument({ ...row, installed: false }, send, ask);
    expect(ask).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith("instruments.download", "piano");
  });
});
