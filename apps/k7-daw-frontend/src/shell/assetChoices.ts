// assetChoices.ts — the files a module's picker offers, re-read from the graph on the click that asks,
// so a file dropped since the last look is offered. A read that fails is said: the click did something.

import type { WebGraph } from "@studio/graph-model";

/** The command that writes a file-valued param: `node param <node> <param> <file>`, all three quoted, `none` left bare (docs/moduleBuilder.md). */
export function assetParamCommand(
  module: string,
  param: string,
  file: string,
): string {
  return file
    ? `node param "${module}" "${param}" "${file}"`
    : `node param "${module}" "${param}" none`;
}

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
