// dockPlan.ts — what the open file asks the editor to dock, as plain data read off its text. The
// editor acts when the plan CHANGES, so a keystroke that moves nothing re-reads and rebuilds nothing.

import { clipWindowBand } from "@studio/k7-wasm/buffer";
import {
  fileStem,
  findUseRack,
  inActiveProject,
  isAudioClipFile,
  isClipFile,
  isSeqFile,
  moduleBehind,
  norm,
  rackKeyOf,
} from "@studio/k7-wasm/paths";
import type { Hints } from "@studio/web-protocol";
import { rackSliceRanges } from "./sliceSymbols";
import type { WebProject } from "./types";

/** The grid a clip's window is read and written on, defaulted rather than optional: an edge spelled in SECONDS needs no grid at all. */
export const gridOf = (p: WebProject | null | undefined) => ({
  tempo: p?.tempo || 120,
  num: p?.timeSigNumerator || 4,
  den: p?.timeSigDenominator || 4,
});

type Ranges = ReturnType<typeof rackSliceRanges>;

export type DockPlan =
  | { kind: "none" }
  /** A sequence's notes, named by its path. */
  | { kind: "seq"; path: string }
  /** A sequence driving a slice rack: the rack's source under it. */
  | { kind: "rackSeq"; path: string; source: string; ranges: Ranges }
  /** A clip file; `band` is its window on the default grid, which moves when the text's `from`/`to` do. */
  | {
      kind: "clip";
      stem: string;
      audio: boolean;
      band: ReturnType<typeof clipWindowBand> | null;
    }
  /** A slice rack's own file: its source with every symbol's window. */
  | { kind: "rack"; source: string; ranges: Ranges };

export function dockPlan(
  file: { path: string; content: string; binary?: boolean } | null,
  hints: Hints,
  activeProject: string | null,
  popin: boolean,
): DockPlan {
  if (!file || file.binary) return { kind: "none" };
  const p = norm(file.path);
  // A clip of another project would be looked up in THIS project's compiled doc, and answer wrong or not at all.
  if (!inActiveProject(p, activeProject)) return { kind: "none" };
  if (isSeqFile(p)) {
    // Each symbol's [from,to] is drawn on the source of the SLICE rack the sequence drives.
    const useRack = findUseRack(file.content);
    const rack = useRack ? hints.racks[useRack] : undefined;
    return rack && rack.rackType === "slice" && rack.source
      ? {
          kind: "rackSeq",
          path: p,
          source: rack.source,
          ranges: rackSliceRanges(rack.symbols),
        }
      : { kind: "seq", path: p };
  }
  if (isClipFile(p)) {
    const audio = isAudioClipFile(file.content);
    return {
      kind: "clip",
      stem: fileStem(p),
      audio,
      band: audio ? clipWindowBand(file.content, gridOf(null), true) : null,
    };
  }
  // `rackKeyOf` answers for both spellings of a rack's file.
  const key = rackKeyOf(p);
  const rack = key ? hints.racks[key] : undefined;
  if (rack?.rackType !== "slice" || !rack.source) return { kind: "none" };
  // In the popin SPLIT the module pane docks this same picture, and the module's is the editable one.
  if (popin && moduleBehind(file.content, hints, p) != null)
    return { kind: "none" };
  return {
    kind: "rack",
    source: rack.source,
    ranges: rackSliceRanges(rack.symbols),
  };
}
