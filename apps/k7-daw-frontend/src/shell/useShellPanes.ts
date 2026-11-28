// useShellPanes.ts — which page is on screen, which pane owns the keys, the dock's slot and the module
// builder's takeover of the editor. There is never a split: `full` is one pane, never null, and
// every pane stays mounted whatever it answers (docs/shell.md).

import { askConfirm } from "@studio/project-shell/ask";
import type { BuilderPane } from "@studio/ui-module-builder";
import { useElementSize } from "@studio/ui-timeline/measure";
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import type { FloatState } from "../floatingRect";
import type { DockOccupant, EditorDockState } from "../hooks/useEditorDock";
import { useLatest } from "../hooks/useLatest";
import type { SetStatus } from "../hooks/useLogs";
import type { RemoteHolds } from "../hooks/useRemoteHolds";
import { SWITCHER_ORDER, useRemoteTakeover } from "../hooks/useRemoteHolds";
import { m } from "../paraglide/messages.js";
import { type Pane, type Panel, viewPanes } from "../routes";
import type { EditFocus } from "../shellEquality";
import { PANE_META } from "../shellMeta";
import type { GraphSlot } from "../ui/commands/context";
import { DOCK_OF_PANEL } from "./panels";

interface UseShellPanesDeps {
  builder: { path: string; pane: BuilderPane } | null;
  chosen: Pane | null;
  dock: EditorDockState;
  editorPopin: boolean;
  focusPane: Pane;
  graphSlot: GraphSlot | null;
  hasTimeline: boolean;
  hasTurntables: boolean;
  locked: boolean;
  lockedSay: () => string;
  remote: RemoteHolds;
  setBuilder: Dispatch<
    SetStateAction<{ path: string; pane: BuilderPane } | null>
  >;
  setDockOpen: (open: boolean | ((cur: boolean) => boolean)) => void;
  setEditTarget: Dispatch<SetStateAction<EditFocus | null>>;
  setFocusPane: Dispatch<SetStateAction<Pane>>;
  setFull: Dispatch<SetStateAction<Pane | null>>;
  setGraphSlot: Dispatch<SetStateAction<GraphSlot | null>>;
  setPanel: (next: Panel | null) => void;
  setSidePanel: Dispatch<SetStateAction<"logs" | null>>;
  setStatus: SetStatus;
  setViewportWindow: (next: (cur: FloatState) => Partial<FloatState>) => void;
  showDock: (occupant: DockOccupant) => void;
  viewportOpen: boolean;
}

export function useShellPanes(d: UseShellPanesDeps) {
  const {
    builder,
    chosen,
    dock,
    editorPopin,
    focusPane,
    graphSlot,
    hasTimeline,
    hasTurntables,
    locked,
    lockedSay,
    remote,
    setBuilder,
    setDockOpen,
    setEditTarget,
    setFocusPane,
    setFull,
    setGraphSlot,
    setPanel,
    setSidePanel,
    setStatus,
    setViewportWindow,
    showDock,
    viewportOpen,
  } = d;
  // The second pane of the current view and the ring `tab` walks — the layout's own list, the editor excluded (`viewPanes` in routes.ts).
  const layout = useMemo(
    () =>
      viewPanes({
        timeline: hasTimeline,
        turntables: hasTurntables,
      }),
    [hasTimeline, hasTurntables],
  );
  const ringPanes = layout.ring;
  /** The page a project opens on: its arrangement when it declares one, else the first pane it does (docs/shell.md). */
  const homePane: Pane = ringPanes.includes("timeline")
    ? "timeline"
    : ringPanes[0];
  /** The ONE page on screen — never null: there is no split, a second view being the bottom panel's job. */
  const full: Pane =
    chosen && layout.fullscreen.includes(chosen) ? chosen : homePane;

  // Whether there is an arrangement on screen — the SURFACE's answer, and now the only one.
  const noArrangement = !hasTimeline;

  // The popin IS the active pane while it is up: the pane underneath must not also answer the keys.
  const activePane = editorPopin ? "editor" : full;
  const visible = useCallback((p: Pane) => full === p, [full]);

  /** Is the chains pane off screen? ONE answer, read by the class that hides it and by the `active` it is handed. */
  const chainsOffScreen = full !== "chains";
  /** Is ANY view of the graph on screen? Only then does a command bring a graph back (docs/shell.md, "A graph only when one is on screen"). */
  const graphOnScreen =
    !chainsOffScreen || (dock.open && dock.occupant !== "events");
  const graphOnScreenRef = useLatest(graphOnScreen);

  const timelineVisible = visible("timeline");
  /** The DESK alone on screen: the transport then drives nothing visible — docs/shell.md. */
  const deskOnly = visible("turntables") && !timelineVisible && !viewportOpen;
  // The bar's buttons, absent where there is nothing to address; its minimap, only for an ARRANGEMENT (docs/shell.md, "The project bar").
  const showTransport = (!noArrangement || hasTurntables) && !deskOnly;
  // The bar itself is always there, its left slot being the way home; over the editor popin it floats above it.
  const barFloating = editorPopin;

  /** How tall the floating bar is, so the popin can stop ABOVE it — measured, since the bar's row depends on what it holds. */
  const stripRef = useRef<HTMLDivElement | null>(null);
  const stripH = useElementSize(stripRef, [barFloating]).h;

  const focusOn = useCallback(
    (p: Pane) => {
      if (p === focusPane) return;
      setFocusPane(p);
      setEditTarget(null);
    },
    [focusPane],
  );

  /** Give one pane the whole screen — the ONE road there, and the point where a layout without that pane refuses out loud. */
  const fullscreen = useCallback(
    (p: Pane) => {
      const taken = remote.reasonOf(p);
      if (taken) {
        setStatus(taken);
        return;
      }
      if (!layout.fullscreen.includes(p)) {
        setStatus(
          m["status.noSuchSurface"]({
            surface: PANE_META[p].label.toLowerCase(),
          }),
        );
        return;
      }
      // Another page closes the bottom panel: it was open on what the PAGE showed, and is about something else now.
      if (p !== full) setPanel(null);
      setFull(p);
      focusOn(p);
    },
    [focusOn, layout, full, remote.reasonOf],
  );
  const switcherOrder = useMemo(
    () => SWITCHER_ORDER.filter((p) => layout.fullscreen.includes(p)),
    [layout],
  );
  useRemoteTakeover({
    inUse: remote.inUse,
    full,
    order: switcherOrder,
    moveTo: fullscreen,
    viewportOpen,
    closeViewport: useCallback(
      () => setViewportWindow(() => ({ open: false })),
      [setViewportWindow],
    ),
  });

  const backToArrangement = useCallback(
    () => fullscreen("timeline"),
    [fullscreen],
  );
  // The layout before the module builder took the editor fullscreen — put back when it closes; undefined = nothing to restore.
  const beforeBuilder = useRef<Pane | null | undefined>(undefined);
  // Whether the open module has unsaved edits: the tree beside the builder can swap it for another.
  const builderDirty = useRef(false);
  const noteBuilderDirty = useCallback((d: boolean) => {
    builderDirty.current = d;
  }, []);
  /** Open the module builder BESIDE the file tree: the editor fullscreened, where the tree is drawn (docs/moduleBuilder.md). */
  const openModuleBuilder = useCallback(
    async (path: string, pane: BuilderPane) => {
      // A reader's builder could only fail at Save: it does not open.
      if (locked) return setStatus(lockedSay());
      // Another module while this one holds unsaved edits: the same question the builder's own Back asks.
      if (builder && builder.path !== path && builderDirty.current) {
        const agreed = await askConfirm({
          title: m["leave.module.title"](),
          body: m["leave.module.body"](),
          confirmLabel: m["common.confirm"](),
          cancelLabel: m["common.cancel"](),
          danger: true,
        });
        if (!agreed) return;
      }
      // A layout with no editor to fullscreen would hide the builder inside a hidden pane: open nothing.
      if (full !== "editor" && !layout.fullscreen.includes("editor")) {
        setStatus(m["status.noEditorForBuilder"]());
        return;
      }
      builderDirty.current = false;
      setBuilder({ path, pane });
      if (full === "editor") return;
      if (beforeBuilder.current === undefined) beforeBuilder.current = chosen;
      fullscreen("editor");
    },
    [builder, chosen, full, fullscreen, layout, locked, lockedSay],
  );
  const closeModuleBuilder = useCallback(() => {
    builderDirty.current = false;
    setBuilder(null);
    const back = beforeBuilder.current;
    beforeBuilder.current = undefined;
    if (back !== undefined) setFull(back);
  }, []);

  const paneProps = (p: Pane) => ({
    onPointerDown: () => focusOn(p),
  });

  // The keys follow the page: one pane on screen is the one that owns them.
  useEffect(() => {
    if (focusPane !== full) setFocusPane(full);
  }, [full, focusPane]);

  // Pressing the occupant on show closes the dock; any other switches it (docs/shell.md).
  const togglePanel = useCallback(
    (p: Panel) => {
      if (p === "logs")
        return setSidePanel((cur) => (cur === "logs" ? null : "logs"));
      const want = DOCK_OF_PANEL[p];
      if (dock.open && dock.occupant === want) setDockOpen(false);
      else showDock(want);
    },
    [dock.open, dock.occupant, setDockOpen, showDock],
  );
  /** Put something in the slot and show it: the `event` panel is the one place the slot is drawn. */
  const openEvent = useCallback(
    (slot: NonNullable<typeof graphSlot>) => {
      setGraphSlot(slot);
      // A lane's signal path is the chain's; every other occupant is the Events'.
      showDock(slot.kind === "trackModules" ? "chain" : "events");
    },
    [showDock],
  );
  /** The occupant's ✕ and Escape: the event is let go, and the dock that drew it goes with it. */
  const closeEvent = useCallback(() => {
    setGraphSlot(null);
    setDockOpen(false);
  }, [setDockOpen]);
  /** The dock's own Close: the dock goes and so does the slot it drew, but the Mixer drew none. */
  const closeDock = useCallback(() => {
    setDockOpen(false);
    if (dock.occupant !== "mixer") setGraphSlot(null);
  }, [setDockOpen, dock.occupant]);
  // The editor survives a lane's chain taking the slot, and comes back when the dock returns to the Events.
  const dockOccupant = useRef<GraphSlot | null>(null);
  if (graphSlot?.kind !== "trackModules") dockOccupant.current = graphSlot;
  const dockSlot =
    graphSlot?.kind === "trackModules" ? dockOccupant.current : graphSlot;
  /** The slot as it is on SCREEN — what the keys and the footer's badges may act on, a hidden occupant's clip being nobody's target. */
  const shownSlot = !dock.open
    ? null
    : dock.occupant === "events"
      ? dockSlot
      : dock.occupant === "chain" && graphSlot?.kind === "trackModules"
        ? graphSlot
        : null;

  return {
    ringPanes,
    homePane,
    full,
    noArrangement,
    activePane,
    visible,
    chainsOffScreen,
    graphOnScreenRef,
    showTransport,
    stripRef,
    stripH,
    focusOn,
    fullscreen,
    backToArrangement,
    noteBuilderDirty,
    openModuleBuilder,
    closeModuleBuilder,
    paneProps,
    togglePanel,
    openEvent,
    closeEvent,
    closeDock,
    dockSlot,
    shownSlot,
  };
}
