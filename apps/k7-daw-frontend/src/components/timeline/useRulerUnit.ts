// useRulerUnit.ts — the pane's view toggles and the ruler's unit: lanes expanded, automation rows, and
// bars or seconds. A picture arriving picks seconds only until somebody presses the clock button.
//

import { useCallback, useEffect, useRef } from "react";
import { useShell, useShellStore } from "../../state/shellStore";
import type { RulerMode } from "../Ruler";

interface UseRulerUnitDeps {
  fps: number | undefined;
  lanesLocked: boolean;
}

export function useRulerUnit(d: UseRulerUnitDeps) {
  const { fps, lanesLocked } = d;
  // Expanded: taller lanes showing each clip's content. A per-session view toggle, on by default, not a saved preference.
  const wantExpanded = useShell((s) => s.lanesExpanded);
  const setExpanded = useShell((s) => s.setLanesExpanded);
  const expanded = wantExpanded && !lanesLocked;
  // Whether each lane's automation rows are drawn under it — a view toggle like Expand, writing nothing.
  const showAutomation = useShell((s) => s.automationShown);
  const setShowAutomation = useShell((s) => s.setAutomationShown);
  // Which unit the RULER counts in: a song carrying picture is read in bars while you write it and in seconds while you cut it.
  const shellStore = useShellStore();
  const rulerSeconds = useShell((s) => s.rulerSeconds);
  const setRulerSeconds = useShell((s) => s.setRulerSeconds);
  const rulerMode: RulerMode = rulerSeconds ? "seconds" : "bars";
  // Set once the clock button is pressed: from then on the picture arriving no longer picks the unit.
  const rulerChosen = useRef(false);
  useEffect(() => {
    // A picture project opens in seconds, once, as a store write the bar then shows; a press of the clock ends it.
    if (fps && !rulerChosen.current) {
      rulerChosen.current = true;
      setRulerSeconds(true);
    }
  }, [fps, setRulerSeconds]);
  const toggleRuler = useCallback(() => {
    rulerChosen.current = true;
    setRulerSeconds(!shellStore.getState().rulerSeconds);
  }, [setRulerSeconds, shellStore]);

  return {
    wantExpanded,
    setExpanded,
    expanded,
    showAutomation,
    setShowAutomation,
    rulerMode,
    toggleRuler,
  };
}
