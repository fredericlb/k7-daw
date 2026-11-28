// cameraTake.ts — opening a picture lane's take: a lens, then a recorder spooling to disk. Each take
// has its own `alive`, so one stopped while its lens was opening cannot mistake a newer take for itself,
// and every path that abandons or fails lets the lens go.

import type { Lens } from "@studio/ui-eyes/camera";
import { releaseLens } from "@studio/ui-eyes/camera";
import type { Spool } from "./takeSpool";

/** One take at a time, numbered: `begin` and `abandon` both end the one before. */
export function takeSlot() {
  let current = 0;
  return {
    begin: (): (() => boolean) => {
      const mine = ++current;
      return () => mine === current;
    },
    abandon: (): void => {
      current += 1;
    },
  };
}

export interface CameraTake {
  lens: Lens;
  stream: MediaStream;
  recorder: MediaRecorder;
  spool: Spool;
}

export type CameraTakeProblem =
  /** No stream came: the lens says why, or says nothing. */
  | { kind: "none"; reason: string | null }
  /** The lens or the recorder threw. */
  | { kind: "failed"; reason: string };

export interface CameraTakeDeps {
  openLens: () => Promise<Lens>;
  record: (
    stream: MediaStream,
    alive: () => boolean,
  ) => Promise<{ recorder: MediaRecorder; spool: Spool } | null>;
  alive: () => boolean;
}

/** The take ready to start; null when abandoned (silently) and a problem when it failed. */
export async function openCameraTake(
  deps: CameraTakeDeps,
): Promise<CameraTake | CameraTakeProblem | null> {
  let lens: Lens | undefined;
  try {
    lens = await deps.openLens();
    // Stopped while the camera was opening: a permission prompt outlives a short take.
    if (!deps.alive()) {
      releaseLens(lens);
      return null;
    }
    const stream = lens.stream;
    if (!stream) {
      releaseLens(lens);
      return { kind: "none", reason: lens.problem };
    }
    const recorded = await deps.record(stream, deps.alive);
    if (!recorded || !deps.alive()) {
      recorded?.spool.discard();
      releaseLens(lens);
      return null;
    }
    return { lens, stream, ...recorded };
  } catch (e) {
    if (lens) releaseLens(lens);
    return deps.alive()
      ? { kind: "failed", reason: (e as Error).message }
      : null;
  }
}
