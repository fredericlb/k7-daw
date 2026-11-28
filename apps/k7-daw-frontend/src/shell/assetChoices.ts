// assetChoices.ts — the files a module's picker offers, re-read from the graph on the click that asks,
// so a file dropped since the last look is offered. A read that fails is said: the click did something.

import type { WebGraph } from "@studio/graph-model";

export function readAssetChoices(
  graph: () => Promise<WebGraph>,
  module: string,
  open: (files: string[]) => void,
  failed: (error: Error) => void,
): Promise<void> {
  return graph().then((g) => {
    // The MODULE's own assets/ and its ancestors'.
    const step = Object.values(g.chains ?? {})
      .flatMap((c) => c.use ?? [])
      .find((s) => s.module === module);
    open(step?.assetChoices ?? []);
  }, failed);
}
