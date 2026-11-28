// shellLayoutVars.ts — the CSS variables the dock, the right panel and the rail set on the shell, so
// the floating row, the panels and the toasts keep clear of one another. A phone sets none
// (docs/shell.md).

import type { EditorDockState } from "../hooks/useEditorDock";
import type { useRailPanels } from "./useRailPanels";

interface ShellLayoutVarsDeps {
  dock: EditorDockState;
  isMobile: boolean;
  railOpen: boolean;
  shownId: ReturnType<typeof useRailPanels>["shownId"];
}

export function shellLayoutVars(d: ShellLayoutVarsDeps) {
  const { dock, isMobile, railOpen, shownId } = d;
  // A right panel ends above the dock, and the toasts sit above it too (spec: bottom-editors.md).
  const dockUp = dock.open && !isMobile;
  const railShown = railOpen;
  // The floating row (bar, controls) sits 16 px from the foot, or right above the dock when it is open (docs/shell.md).
  const floatBottom = !dockUp
    ? "16px"
    : dock.expanded
      ? "calc(100% - 16px - var(--k7-float-h))"
      : `calc(16px + ${dock.height}px + var(--k7-dock-gap))`;
  const aboveRow = "calc(var(--k7-float-bottom) + var(--k7-float-h) + 8px)";
  const shellVars: Record<string, string> | null = !isMobile
    ? {
        "--k7-float-bottom": floatBottom,
        // The turntables pane's foot: it ends above the row, its controls reaching it; an expanded dock covers the pane.
        "--k7-desk-foot": dock.expanded && dockUp ? "0px" : aboveRow,
        // The lanes' room under the last one: the floating row, lifted above an open dock (TimelineTab.tsx).
        ...(dockUp && !dock.expanded
          ? {
              "--k7-lanes-bottom": `calc(${floatBottom} + var(--k7-float-h) + 8px)`,
            }
          : {}),
        "--k7-dock-top": "calc(16px + var(--k7-float-h))",
        // The unfolded rail: the right panel, the dock and the toasts keep clear of it (shell/PanelRail.tsx).
        ...(railShown
          ? {
              "--k7-panel-right": "var(--k7-rail-clear)",
              "--k7-dock-right": "var(--k7-rail-clear)",
              "--toast-right": "var(--k7-rail-clear)",
            }
          : {}),
        ...(shownId
          ? {
              "--toast-right": railShown
                ? "calc(var(--k7-toast-right-panel-open) + var(--k7-rail-w))"
                : "var(--k7-toast-right-panel-open)",
            }
          : {}),
        // The toasts and a right panel end above the row; an expanded dock leaves the row its top.
        "--toast-bottom": dock.expanded && dockUp ? "96px" : aboveRow,
        // Under the running spinner, which holds the top-right corner while something runs (shell/RunningBubble.tsx).
        "--toast-top": "calc(16px + var(--k7-float-h) + 8px)",
        ...(dock.expanded && dockUp
          ? {}
          : { "--k7-panel-bottom-open": aboveRow }),
      }
    : null;

  return { railShown, shellVars };
}
