// useKeyConditions.ts — what the conditional key bindings (keys.ts) may ask: the layers Esc backs
// out of, what the timeline and the clip editors are doing, and what the caret is over. A condition
// is absent rather than false: keys.ts tests truthiness.

import { fileStem } from "@studio/k7-wasm/paths";
import { useMemo } from "react";
import type { ConditionCtx } from "../keys";
import { rollCondition } from "../rollMode";
import type { Pane } from "../routes";
import { pictureRowId } from "../rows";
import type { EditFocus } from "../shellEquality";
import { modeCondition, type TimelineMode } from "../timelineMode";
import type { Tool } from "../timelineTools";
import type { GraphSlot } from "../ui/commands/context";
import { waveCondition } from "../waveMode";

interface UseKeyConditionsDeps {
  activePane: Pane;
  anyPopin: boolean;
  caret: {
    row: string;
    beat: number;
    trackId: string | null;
    tc: string | null;
    eventTc: string | null;
    selection: { tracks: string; from: string; to: string } | null;
  } | null;
  clipSel: boolean;
  editTarget: EditFocus | null;
  focusPane: Pane;
  full: Pane;
  homePane: Pane;
  midiLearning: boolean;
  rollMode: "create" | "remove" | "select" | "takes" | null;
  shownSlot: GraphSlot | null;
  tlView: {
    mode: TimelineMode;
    tool: Tool;
    selecting: boolean;
    zoomed: boolean;
    loop: boolean;
    expanded: boolean;
  };
  waveView: "list" | "onsets" | "standard" | "takes" | "warp" | null;
}

export function useKeyConditions(d: UseKeyConditionsDeps) {
  const {
    activePane,
    anyPopin,
    caret,
    clipSel,
    editTarget,
    focusPane,
    full,
    homePane,
    midiLearning,
    rollMode,
    shownSlot,
    tlView,
    waveView,
  } = d;
  // What the caret is currently over, for the conditional bindings (keys.ts).
  const conditions = useMemo<ConditionCtx>(() => {
    const cond: ConditionCtx = {};
    cond.focus_pane = focusPane;
    // The two layers Esc backs out of before it touches the layout; `popin` counts every registered overlay — see popins.ts.
    if (anyPopin) cond.popin = "1";
    if (midiLearning) cond.midi_learning = "1";
    if (shownSlot) cond.graph_slot = "1";
    // Away from the home page, Escape goes back to it; on it, the key falls through to the bottom panel.
    if (full !== homePane) cond.fullscreen = "1";
    if (caret?.trackId) cond.caret_track = caret.trackId;
    // …and the PICTURE lane under it, which reports no track id and arms through its own verb.
    const pic = pictureRowId(caret?.row);
    if (pic) cond.caret_picture = pic;
    // A rectangle, on whichever grid drew it: `z` stays the timeline's, but ⇧L means 'loop what is selected' anywhere (keys.ts).
    if (tlView.selecting) cond.timeline_selection = "1";
    if (tlView.zoomed) cond.timeline_zoomed = "1";
    if (tlView.loop) cond.timeline_loop = "1";
    // The timeline's MODE and TOOL, one condition per name — `{ if: "tl_select" }` is the truthiness test keys.ts does (docs/timeline.md).
    cond[modeCondition(tlView.mode)] = "1";
    cond.timeline_mode = tlView.mode;
    cond.timeline_tool = tlView.tool;
    // Both gated on the timeline OWNING the keys: a tool belongs to a surface, and one you are not looking at is one you cannot see.
    if (activePane === "timeline") cond.timeline_active = "1";
    if (activePane === "timeline" && tlView.tool !== "pointer")
      cond.tool_held = "1";
    // The WAVEFORM's mode, when an audio clip is the one open — its picture and its gestures are one thing (waveMode.ts).
    if (waveView && shownSlot?.kind === "clip") {
      cond.wave_open = "1";
      cond[waveCondition(waveView)] = "1";
      cond.wave_mode = waveView;
      // `wave_marks` is Esc's rung: standard touches no mark, so there is nothing to back out OF there.
      if (waveView !== "standard") cond.wave_marks = "1";
    }
    // …and the ROLL's, on the same terms — one clip pane draws one leaf or the other, never both.
    if (rollMode && shownSlot?.kind === "clip") {
      cond.roll_open = "1";
      cond[rollCondition(rollMode)] = "1";
      cond.roll_mode = rollMode;
      // Esc's rung, for the same reason as the wave's: `select` writes nothing, so there is nothing to back out of.
      if (rollMode !== "select") cond.roll_armed = "1";
    }
    if (clipSel && shownSlot?.kind === "clip") cond.clip_selection = "1";
    // …and the grid itself, whether or not it holds a rectangle: `x` acts on the caret's own cell when there is none.
    if (shownSlot?.kind === "clip") cond.clip_grid = "1";
    // No `clipboard_events` / `clipboard_notes` condition: there is one paste verb and its binding is unconditional (keys.ts).
    if (editTarget?.kind === "seq")
      cond.hover_midi_sequence = fileStem(editTarget.path);
    else if (editTarget?.kind === "clip") {
      if (editTarget.clip.type === "midi")
        cond.hover_midi_sequence = editTarget.clip.name;
      else cond.hover_audio_clip = editTarget.clip.name;
    }
    return cond;
  }, [
    anyPopin,
    midiLearning,
    caret,
    clipSel,
    editTarget,
    shownSlot,
    tlView,
    focusPane,
    full,
    homePane,
    activePane,
    waveView,
    rollMode,
  ]);

  return { conditions };
}
