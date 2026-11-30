// laneMenu.ts — a right-click on the bare lane: the ring of the POSITION, with the click's timecode snapped to the cell the caret press uses.
// A reader would get wrong which menu a gutter opens: the track's, from TrackHeader; this one is only for the lane body where no clip is.

import { beatsToPosition } from "@studio/k7-wasm/timecode";
import type { MenuCtx } from "../../contextMenu";
import type { WebProject, WebTrack } from "../../types";

/** Open the position menu where `e` landed on lane `t`; a clip's own handler stops the event before it gets here. */
export function openPositionMenu(
  e: React.MouseEvent<HTMLElement>,
  d: {
    t: WebTrack;
    beatLo: number;
    ppb: number;
    proj: WebProject;
    selRange: { tracks: string; from: string; to: string } | null;
    loopOn: boolean;
    onContextMenu: (ctx: MenuCtx, x: number, y: number) => void;
  },
): void {
  e.preventDefault();
  const rect = e.currentTarget.getBoundingClientRect();
  const beat = Math.max(
    0,
    Math.floor(d.beatLo + (e.clientX - rect.left) / d.ppb),
  );
  d.onContextMenu?.(
    {
      kind: "track-lane",
      id: d.t.id,
      tc: beatsToPosition(
        beat,
        d.proj.timeSigNumerator,
        d.proj.timeSigDenominator,
      ),
      // The ruler's precedence: a rectangle is looped, otherwise a loop is cleared.
      loop: d.selRange ? "set" : d.loopOn ? "clear" : undefined,
      sel: d.selRange ?? undefined,
    },
    e.clientX,
    e.clientY,
  );
}
