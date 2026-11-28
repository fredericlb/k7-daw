// A keystroke that moves nothing leaves the plan equal, so the editor's dock is not rebuilt for it.

import type { Hints } from "@studio/web-protocol";
import { describe, expect, it } from "vitest";
import { dockPlan } from "./dockPlan";

const hints = {
  racks: {
    "kit/chop": {
      rackType: "slice",
      source: "break.wav",
      symbols: [{ symbol: "a", from: 0, to: 1 }],
    },
  },
} as unknown as Hints;

const plan = (path: string, content: string) =>
  JSON.stringify(dockPlan({ path, content }, hints, ".", false));

describe("dockPlan", () => {
  it("is unchanged by text the dock does not read", () => {
    const text = `source("a.wav")\nfrom(1)\nto(2)\n`;
    expect(plan("clips/a.k7x", `${text}// a note\n`)).toBe(
      plan("clips/a.k7x", text),
    );
  });

  it("changes with a clip's window", () => {
    const window = (to: number) => `source("a.wav")\nfrom(1)\nto(${to})\n`;
    expect(plan("clips/a.k7x", window(3))).not.toBe(
      plan("clips/a.k7x", window(2)),
    );
  });

  it("names a sequence by its path, whatever its notes", () => {
    expect(plan("sequences/s.k7x", "notes: x")).toBe(
      plan("sequences/s.k7x", "notes: x y"),
    );
  });

  it("docks nothing for another file", () => {
    expect(dockPlan(null, hints, ".", false)).toEqual({ kind: "none" });
    expect(
      dockPlan({ path: "project.k7x", content: "" }, hints, ".", false),
    ).toEqual({ kind: "none" });
  });
});
