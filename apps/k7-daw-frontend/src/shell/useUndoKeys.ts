// useUndoKeys.ts — the project journal from the keyboard and from two- and three-finger taps, and the
// toast a finished process says. The key listener captures: the text pane's own history is spent
// first, and a second press soon after reaches the journal.

import { showToast } from "@studio/project-shell/toast";
import { type HistoryDeps, runRedo, runUndo } from "@studio/project-shell/undo";
import { type RefObject, useEffect, useRef } from "react";
import type { EditorHandle } from "../components/EditorTab";
import { isTyping } from "../hooks/useWindowKey";
import { MultiTap } from "../multiTap";
import { m } from "../paraglide/messages.js";
import { watchProcessEnds } from "../processes";
import type { OverlaySlice } from "../state/overlaySlice";

/** How long a second Ctrl+Z has, once the text pane's own history is spent, to reach the project journal. */
const JOURNAL_ARM_MS = 3000;

interface UseUndoKeysDeps {
  commandsPage: boolean;
  editorRef: RefObject<EditorHandle | null>;
  historyDeps: HistoryDeps;
  undoConfirm: OverlaySlice["undoConfirm"];
}

export function useUndoKeys(d: UseUndoKeysDeps) {
  const { commandsPage, editorRef, historyDeps, undoConfirm } = d;
  // When a Ctrl+Z last met the end of the text pane's history: the next one, soon after, goes to the journal.
  const journalArmedAt = useRef(0);
  // Ctrl+Z / Ctrl+Y — the project journal, captured so it runs before CodeMirror's keymap and spends the buffer's history first (project-shell/undo.ts).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The PAGE owns the surface; a docked panel does not, and Ctrl+Z belongs to the project underneath it either way.
      if (commandsPage || undoConfirm) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const h = editorRef.current;
      // Ctrl+S off the text pane: no "Save page as" — say instead that nothing needs saving (the pane flushes its own).
      if (key === "s" && !e.shiftKey && !h?.editorFocused()) {
        e.preventDefault();
        showToast({ message: m["save.automatic"]() });
        return;
      }
      if (key !== "z" && key !== "y") return;
      const isRedo = key === "y" || (key === "z" && e.shiftKey);
      if (h?.editorFocused()) {
        // Spend the buffer's own keystroke history first; once it is empty, fall through to the project journal.
        const depth = isRedo ? h.localRedoDepth() : h.localUndoDepth();
        if (depth > 0) {
          e.preventDefault();
          e.stopPropagation();
          if (isRedo) h.localRedo();
          else h.localUndo();
          return;
        }
        // …but not on the same press: typing Ctrl+Z through the text must not silently undo a timeline edit next.
        const now = Date.now();
        if (now - journalArmedAt.current > JOURNAL_ARM_MS) {
          e.preventDefault();
          e.stopPropagation();
          journalArmedAt.current = now;
          showToast({
            message: isRedo ? m["undo.textEndRedo"]() : m["undo.textEnd"](),
          });
          return;
        }
        journalArmedAt.current = 0;
      } else {
        // A plain input (command bar, a rename field) keeps its own native text undo.
        if (isTyping(e)) return;
      }
      e.preventDefault();
      e.stopPropagation();
      void (isRedo ? runRedo(historyDeps) : runUndo(historyDeps));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [commandsPage, historyDeps, undoConfirm]);

  // A process this page saw running says how it ended, once, as a toast: no list keeps ended work (docs/processes.md).
  useEffect(
    () =>
      watchProcessEnds((p) =>
        showToast(
          p.state === "failed"
            ? {
                message: p.detail
                  ? m["processes.toastFailedWhy"]({
                      label: p.label,
                      why: p.detail,
                    })
                  : m["processes.toastFailed"]({ label: p.label }),
                variant: "error",
              }
            : {
                message: m["processes.toastDone"]({ label: p.label }),
                variant: "success",
              },
        ),
      ),
    [],
  );

  // Two fingers double-tapped: undo; three: redo — the touch shell's Ctrl+Z and Ctrl+Y, on the same journal (multiTap.ts).
  useEffect(() => {
    const g = new MultiTap((fingers) => {
      if (commandsPage || undoConfirm) return;
      void (fingers === 3 ? runRedo(historyDeps) : runUndo(historyDeps));
    });
    const pts = (l: TouchList) =>
      Array.from(l, (t) => ({ id: t.identifier, x: t.clientX, y: t.clientY }));
    const start = (e: TouchEvent) =>
      g.down(pts(e.changedTouches), e.touches.length);
    const move = (e: TouchEvent) => g.move(pts(e.changedTouches));
    const end = (e: TouchEvent) => g.up(e.touches.length);
    const cancel = () => g.cancel();
    const opts = { passive: true, capture: true } as const;
    window.addEventListener("touchstart", start, opts);
    window.addEventListener("touchmove", move, opts);
    window.addEventListener("touchend", end, opts);
    window.addEventListener("touchcancel", cancel, opts);
    return () => {
      window.removeEventListener("touchstart", start, opts);
      window.removeEventListener("touchmove", move, opts);
      window.removeEventListener("touchend", end, opts);
      window.removeEventListener("touchcancel", cancel, opts);
    };
  }, [commandsPage, historyDeps, undoConfirm]);
}
