// deskGraph.ts — the compiled chains the desk binds against. One failed read keeps the graph already
// read for this project: dropping to none unbinds every control of a set that is playing.

import type { WebGraph } from "@studio/graph-model";

export interface DeskGraph {
  project: string;
  graph: WebGraph | null;
}

/** What the desk draws after a read of `project`; `read` is null when it failed. */
export function nextDeskGraph(
  prev: DeskGraph,
  project: string,
  read: WebGraph | null,
): DeskGraph {
  if (read) return { project, graph: read };
  return prev.project === project ? prev : { project, graph: null };
}
