// The graph mounts: a server render of DomChains over a laid-out graph (the stories' crossfade),
// which draws every card, the cable canvas and the label layer without a DOM.

import type { WebGraph, WebModuleCategory } from "@studio/graph-model";
import { buildGraph, layout } from "@studio/ui-chains/graph";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ModuleIcon, moduleGlyph } from "./moduleIcons";

beforeAll(() => {
  // The hidden widget host builds an iframe as a card renders.
  const element = () => ({ style: {}, setAttribute() {}, remove() {} });
  vi.stubGlobal("document", {
    createElement: element,
    body: { appendChild() {} },
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal("window", {
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    addEventListener() {},
    removeEventListener() {},
  });
});

const AUDIO = "audio" as const;
const step = (module: string) => ({
  module,
  category: "audio" as WebModuleCategory,
  emits: AUDIO,
});
const GRAPH: WebGraph = {
  chains: {
    gtr: {
      from: "gtr",
      use: [step("crossfade")],
      out: [{ to: "OUT", gain: 1 }],
    },
    synth: { from: "synth", use: [step("reverb")], out: [] },
  },
  tracks: ["gtr", "synth"],
  warnings: [],
};

describe("DomChains", () => {
  it("draws a card per node, the cable canvas and the labels' layer", async () => {
    const { DomChains } = await import("./DomChains");
    const { nodes, edges } = buildGraph(GRAPH);
    const html = renderToString(
      <DomChains
        icons={{ ModuleIcon, moduleGlyph, TrackIcon: () => null }}
        graph={layout(nodes, edges)}
        selected={null}
        onSelect={() => {}}
        command={() => {}}
      />,
    );
    for (const words of ["gtr", "synth", "crossfade", "reverb", "dgx-world"])
      expect(html).toContain(words);
    expect(html).toContain("<canvas");
    expect(html).toContain("<svg");
  });
});
