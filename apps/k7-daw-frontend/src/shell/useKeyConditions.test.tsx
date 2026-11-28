// What each state of the shell says to the conditional key bindings.

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useKeyConditions } from "./useKeyConditions";

type Deps = Parameters<typeof useKeyConditions>[0];

const REST: Deps = {
  activePane: "timeline",
  anyPopin: false,
  caret: null,
  clipSel: false,
  editTarget: null,
  focusPane: "timeline",
  full: "timeline",
  homePane: "timeline",
  midiLearning: false,
  rollMode: null,
  shownSlot: null,
  tlView: {
    mode: "normal",
    tool: "pointer",
    selecting: false,
    zoomed: false,
    loop: false,
    expanded: true,
  },
  waveView: null,
};

function conditionsOf(over: Partial<Deps>) {
  let got: Record<string, unknown> = {};
  function Probe() {
    got = useKeyConditions({ ...REST, ...over }).conditions;
    return null;
  }
  renderToString(<Probe />);
  return got;
}

describe("useKeyConditions", () => {
  it("at rest names the pane and the timeline's mode, nothing to back out of", () => {
    const c = conditionsOf({});
    expect(c.focus_pane).toBe("timeline");
    expect(c.timeline_active).toBe("1");
    for (const k of ["popin", "graph_slot", "fullscreen", "tool_held"])
      expect(c[k]).toBeUndefined();
  });

  it("says a popin, a page away from home and a held tool", () => {
    const c = conditionsOf({
      anyPopin: true,
      full: "chains",
      tlView: { ...REST.tlView, tool: "cut" as never },
    });
    expect(c).toMatchObject({ popin: "1", fullscreen: "1", tool_held: "1" });
  });

  it("speaks of the waveform only while a clip is the one open", () => {
    expect(conditionsOf({ waveView: "standard" }).wave_open).toBeUndefined();
    const c = conditionsOf({
      waveView: "standard",
      shownSlot: { kind: "clip" } as never,
    });
    expect(c.wave_open).toBe("1");
    expect(c.wave_marks).toBeUndefined();
    expect(c.clip_grid).toBe("1");
  });
});
