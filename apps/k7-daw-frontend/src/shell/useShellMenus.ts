// useShellMenus.ts — the command bar written into from elsewhere, the right-click and node menus, and a
// journal step's sentence. The menu reads the catalogue and language through refs, so
// opening it never re-binds a pane's context-menu handler.

import type { EngineClient } from "@studio/engine-browser";
import { radialMenu } from "@studio/k7-wasm/menu";
import { stepSentence } from "@studio/k7-wasm/ui";
import type { CommandJournal } from "@studio/project-shell/project";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { shownNamers } from "../clipNameWords";
import type { CommandBarHandle } from "../components/CommandBar";
import { type MenuCtx, type MenuItem, withAmbient } from "../contextMenu";
import { useLatest } from "../hooks/useLatest";
import type { SetStatus } from "../hooks/useLogs";
import { confirmMenuItem } from "../menuConfirm";
import { menuTarget } from "../menuTitle";
import { type NodeMenuTarget, nodeMenu } from "../nodeMenu";
import { type CaretPanes, runRadialAction } from "../radialActions";
import type { RadialPick } from "../radialEntries";
import type { OverlaySlice, RadialState } from "../state/overlaySlice";
import type { ShellVerbs } from "../state/shellStore";
import type { StatusLineStore } from "../statusLine";
import type { CommandInfo, WebProject } from "../types";

interface UseShellMenusDeps {
  backendCmds: CommandInfo[];
  cmdRef: RefObject<CommandBarHandle | null>;
  /** The panes a ring's copy and paste put the caret on. */
  panes: CaretPanes;
  docRef: RefObject<WebProject | null>;
  engineRef: RefObject<EngineClient | undefined>;
  locale: "en" | "fr";
  paletteOpen: boolean;
  pendingPrewrite: RefObject<string | null>;
  quietCommand: (line: string, journal?: CommandJournal) => Promise<undefined>;
  runCommand: (
    line: string,
    outcome?: { ok: boolean },
    journal?: CommandJournal,
  ) => Promise<void>;
  runCommandRef: RefObject<
    (
      line: string,
      outcome?: { ok: boolean } | undefined,
      journal?: CommandJournal | undefined,
    ) => Promise<void>
  >;
  seek: (seconds: number) => void;
  setMenu: OverlaySlice["setMenu"];
  setRadial: OverlaySlice["setRadial"];
  setPaletteOpen: Dispatch<SetStateAction<boolean>>;
  setStatus: SetStatus;
  shellVerbs: RefObject<ShellVerbs | null>;
  statusStore: StatusLineStore;
  stepText: RefObject<(label: string) => string>;
}

export function useShellMenus(d: UseShellMenusDeps) {
  const {
    backendCmds,
    cmdRef,
    panes,
    docRef,
    engineRef,
    locale,
    paletteOpen,
    pendingPrewrite,
    quietCommand,
    runCommand,
    runCommandRef,
    seek,
    setMenu,
    setPaletteOpen,
    setRadial,
    setStatus,
    shellVerbs,
    statusStore,
    stepText,
  } = d;
  // What the entry under the pointer DOES, borrowing the status line while the menu is open — see ContextMenu.tsx's `onHint`.
  const setMenuHint = statusStore.hint;
  // Read through a ref: the graph's insert callbacks are built on this one, and the chains pane is memoised.
  const paletteOpenRef = useLatest(paletteOpen);
  const prewriteCommand = useCallback(
    (text: string) => {
      // An open bar is written into; a hidden one is opened, and the effect below writes once it is mounted.
      if (paletteOpenRef.current) cmdRef.current?.prewrite(text);
      else {
        pendingPrewrite.current = text;
        setPaletteOpen(true);
      }
    },
    [paletteOpenRef],
  );
  useEffect(() => {
    if (paletteOpen && pendingPrewrite.current != null) {
      cmdRef.current?.prewrite(pendingPrewrite.current);
      pendingPrewrite.current = null;
    }
  }, [paletteOpen]);
  /** A pick from the right-click menu: the bar is a form for COLLECTING arguments, so an entry with nothing left to collect just runs. */
  const pickMenuItem = useCallback(
    async (item: MenuItem) => {
      if (!item.complete) return prewriteCommand(item.command);
      // The catalogue's few `confirm:` entries ask first (menuConfirm.ts).
      if (await confirmMenuItem(item)) void runCommandRef.current(item.command);
    },
    [prewriteCommand],
  );
  // The catalogue in a ref: the menu reads it at open time, and a dependency would rebuild every pane's onContextMenu.
  const cmdCatalogue = useRef<CommandInfo[]>([]);
  cmdCatalogue.current = backendCmds;
  // …and the language, beside it: the entries' descriptions are resolved when the menu opens.
  const cmdLocale = useRef(locale);
  cmdLocale.current = locale;
  const openContextMenu = useCallback(
    (ctx: MenuCtx, x: number, y: number) => {
      const here = withAmbient(ctx);
      const radial = radialMenu(here, cmdCatalogue.current, cmdLocale.current);
      const names = shownNamers(docRef.current?.tracks ?? []);
      setMenu(null);
      setRadial({
        radial,
        ctx: here,
        title: menuTarget(here, names)?.name ?? null,
        x,
        y,
      });
    },
    [setMenu, setRadial, docRef],
  );
  /** A pick from the ring: a row goes the menu's own way, the prompt writes the bar, copy and paste move the caret first. */
  const pickRadial = useCallback(
    (pick: RadialPick, from: RadialState) => {
      if (pick.kind === "item") return void pickMenuItem(pick.item);
      if (pick.kind === "prompt") return prewriteCommand(pick.line);
      void runRadialAction(pick.action, from.ctx, panes, (line) =>
        runCommandRef.current(line),
      );
    },
    [pickMenuItem, prewriteCommand, panes, runCommandRef],
  );
  // A journal step as a sentence and its subject, for the undo toast and the history panel (`stepSentence` in `@studio/k7-wasm/ui`).
  const describeStep = useCallback(
    (label: string) =>
      stepSentence(
        label,
        cmdCatalogue.current,
        cmdLocale.current,
        shownNamers(docRef.current?.tracks ?? []),
      ),
    [docRef],
  );
  stepText.current = describeStep;
  // What the store's verbs call, read at call time so a pane's first effect already reaches these.
  shellVerbs.current = {
    setStatus,
    runCommand,
    quietCommand,
    openContextMenu,
    seek,
    setLoop: (start, end, enabled) =>
      engineRef.current?.loop(start, end, enabled),
  };
  /** A lane's gutter badge on the timeline — the same ContextMenu the right-click uses, over `nodeMenu`'s rows (contextMenu.ts). */
  const openNodeMenu = useCallback(
    (n: NodeMenuTarget, at: { x: number; y: number }) => {
      const items = nodeMenu(n);
      const target = n.module
        ? { entity: "node" as const, name: n.module }
        : null;
      if (!items.length) return;
      setRadial(null);
      setMenu({ items, target, x: at.x, y: at.y });
    },
    [setMenu, setRadial],
  );
  return {
    setMenuHint,
    paletteOpenRef,
    prewriteCommand,
    pickMenuItem,
    pickRadial,
    describeStep,
    openNodeMenu,
  };
}
