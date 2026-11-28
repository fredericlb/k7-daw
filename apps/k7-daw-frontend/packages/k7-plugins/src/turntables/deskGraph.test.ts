// A failed graph read keeps the desk bound, and never lends one project's chains to another.

import type { WebGraph } from "@studio/graph-model";
import { describe, expect, it } from "vitest";
import { nextDeskGraph } from "./deskGraph";

const graph = { chains: {} } as unknown as WebGraph;

describe("nextDeskGraph", () => {
  it("keeps the last graph of this project", () => {
    const read = nextDeskGraph({ project: "a", graph: null }, "a", graph);
    expect(nextDeskGraph(read, "a", null).graph).toBe(graph);
  });

  it("drops it for another project", () => {
    const prev = { project: "a", graph };
    expect(nextDeskGraph(prev, "b", null).graph).toBeNull();
  });
});
