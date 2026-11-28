// A metronome command that fails leaves the icon on what the document says.

import { describe, expect, it, vi } from "vitest";
import { flipMetronome } from "./metronomeToggle";

describe("flipMetronome", () => {
  it("takes the flip back when the command did not go through", async () => {
    const show = vi.fn();
    await flipMetronome(false, show, async () => {});
    expect(show.mock.calls).toEqual([[true], [null]]);
  });

  it("keeps the flip until the document answers a command that went through", async () => {
    const show = vi.fn();
    await flipMetronome(true, show, async (_line, outcome) => {
      outcome.ok = true;
    });
    expect(show.mock.calls).toEqual([[false]]);
  });
});
