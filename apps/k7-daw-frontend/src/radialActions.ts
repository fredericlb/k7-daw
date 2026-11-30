// radialActions.ts — the ring's copy and paste: put the caret where the click was, then run the shell's own `selection copy` or `selection paste`.
// A reader would get wrong that copy takes a command's argument: it reads the caret, so the caret is moved first and the line runs a frame later.

import type { Action, MenuCtx } from "@studio/k7-wasm/menu";
import type { TimelineHandle } from "./components/TimelineTab";
import type { ClipGridHandle } from "./gridCaret";

/** The panes a click's caret is placed on. */
export interface CaretPanes {
  timeline: TimelineHandle | null;
  grid: ClipGridHandle | null;
}

/** Move the caret to what was clicked; false when no pane can take it, so nothing runs against a stale caret. */
function placeCaret(ctx: MenuCtx, panes: CaretPanes): boolean {
  if (ctx.kind === "note")
    return panes.grid?.placeCaret?.(ctx.note, ctx.start) ?? false;
  if (ctx.kind === "track-lane")
    return panes.timeline?.placeCaret(ctx.id, ctx.tc) ?? false;
  if (ctx.kind === "clip" && ctx.track && ctx.tc)
    return panes.timeline?.placeCaret(ctx.track, ctx.tc) ?? false;
  return false;
}

/** Run `action` at the click: the caret goes there, the pane redraws, then the shell's line reads it. */
export async function runRadialAction(
  action: Action,
  ctx: MenuCtx,
  panes: CaretPanes,
  run: (line: string) => Promise<void>,
): Promise<void> {
  if (!placeCaret(ctx, panes)) return;
  await new Promise((done) => requestAnimationFrame(done));
  await run(action === "copy" ? "selection copy" : "selection paste");
}
