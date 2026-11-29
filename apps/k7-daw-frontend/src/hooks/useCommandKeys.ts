// useCommandKeys.ts — the global keydown listener: every binding names a command and runs
// through the caller's runCommand. Apart from App.tsx so a surface alone on a second device
// keeps the same keyboard — the same standing-aside rules, the same ⌃C exception, the same
// double-Shift. See ../keys.ts and ../../docs/external.md.

import { useEffect, useRef } from "react";
import {
  type ConditionCtx,
  keyToken,
  resolveToken,
  SIMPLE_KEYS,
} from "../keys";
import { DOUBLE_SHIFT_MS } from "../shellMeta";
import { isTyping } from "./useWindowKey";

export function useCommandKeys({
  enabled = true,
  conditions,
  runCommand,
  onDoubleShift,
}: {
  /** False while something OWNS the surface — a docked PANEL is deliberately not one of those, since it leaves the panes on screen. */
  enabled?: boolean;
  /** What the caret is over, for the conditional bindings. */
  conditions: ConditionCtx;
  runCommand: (line: string) => void | Promise<void>;
  /** Two lone Shift presses within DOUBLE_SHIFT_MS: whatever this host's command entry is. */
  onDoubleShift: () => void;
}): void {
  // Held in a ref so the two presses survive the listener being rebuilt between them.
  const lastShiftAt = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      // A control that took the key itself (Record on Space, the clock on Enter) has answered it.
      if (e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      // The page walk (F6) is the way OUT of a field or a control, so it passes both guards below.
      const t = keyToken(e);
      const walk =
        (t === "f6" || t === "shift+f6") &&
        !!SIMPLE_KEYS[t]?.startsWith("ui focus ");
      // Two reasons to stand aside: TYPING owns every key, where a focused CONTROL keeps them all but Space and Escape (docs/shell.md).
      if (isTyping(e) && !walk) return;
      const control =
        !!el &&
        (el.tagName === "BUTTON" ||
          el.tagName === "A" ||
          el.tagName === "SELECT");
      if (control && !walk) {
        // What comes back from a focused control is the TRANSPORT's keys, plus Escape; Enter stays the control's.
        const passes =
          t === "esc" ||
          (t !== null &&
            t !== "enter" &&
            !!SIMPLE_KEYS[t]?.startsWith("transport "));
        if (!passes) return;
      }
      // The command entry: two lone Shift presses within DOUBLE_SHIFT_MS, `e.repeat` filtering a held one; what it OPENS is the host's.
      if (
        e.key === "Shift" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.repeat
      ) {
        const now = e.timeStamp;
        if (now - lastShiftAt.current <= DOUBLE_SHIFT_MS) {
          lastShiftAt.current = 0;
          onDoubleShift();
        } else {
          lastShiftAt.current = now;
        }
        return;
      }
      lastShiftAt.current = 0;
      const token = keyToken(e);
      if (!token) return;
      // ⌃C with text actually SELECTED on the page is the browser's copy and is let through — a grid's rectangle is no DOM selection.
      if (token === "ctrl+c") {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      }
      const command = resolveToken(token, conditions);
      if (!command) return;
      e.preventDefault();
      void runCommand(command);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, conditions, runCommand, onDoubleShift]);
}
