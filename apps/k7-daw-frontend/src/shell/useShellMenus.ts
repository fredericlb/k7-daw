// useShellMenus.ts — the command bar written into from elsewhere, the right-click and node menus, and a
// journal step's sentence. The menu reads the catalogue, prefs and language through refs, so
// opening it never re-binds a pane's context-menu handler.

import type { EngineClient } from "@studio/engine-browser";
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
import type { CommandPrefs } from "../commandPrefs";
import type { CommandBarHandle } from "../components/CommandBar";
import {
  contextMenu,
  type MenuCtx,
  type MenuItem,
  type NodeMenuTarget,
  nodeMenu,
  withAmbient,
} from "../contextMenu";
import { useLatest } from "../hooks/useLatest";
import type { SetStatus } from "../hooks/useLogs";
import type { ResourceDropEvent } from "../hooks/useTimelineDrop";
import { confirmMenuItem } from "../menuConfirm";
import { menuTarget } from "../menuTitle";
import { resourceRows } from "../placeResource";
import type { OverlaySlice } from "../state/overlaySlice";
import type { ShellStore, ShellVerbs } from "../state/shellStore";
import type { StatusLineStore } from "../statusLine";
import type { CommandInfo, WebProject } from "../types";

interface UseShellMenusDeps {
  backendCmds: CommandInfo[];
  caret: {
    row: string;
    beat: number;
    trackId: string | null;
    tc: string | null;
    eventTc: string | null;
    selection: { tracks: string; from: string; to: string } | null;
  } | null;
  cmdRef: RefObject<CommandBarHandle | null>;
  commandPrefs: CommandPrefs;
  docRef: RefObject<WebProject | null>;
  engineRef: RefObject<EngineClient | undefined>;
  locale: "en" | "fr";
  onDropResource: (d: ResourceDropEvent) => Promise<void>;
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
  setPaletteOpen: Dispatch<SetStateAction<boolean>>;
  setStatus: SetStatus;
  shell: ShellStore;
  shellVerbs: RefObject<ShellVerbs | null>;
  statusStore: StatusLineStore;
  stepText: RefObject<(label: string) => string>;
}

export function useShellMenus(d: UseShellMenusDeps) {
  const {
    backendCmds,
    caret,
    cmdRef,
    commandPrefs,
    docRef,
    engineRef,
    locale,
    onDropResource,
    paletteOpen,
    pendingPrewrite,
    quietCommand,
    runCommand,
    runCommandRef,
    seek,
    setMenu,
    setPaletteOpen,
    setStatus,
    shell,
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
      if (item.place) return void onDropResource(item.place);
      if (!item.complete) return prewriteCommand(item.command);
      // The catalogue's few `confirm:` entries ask first (menuConfirm.ts).
      if (await confirmMenuItem(item)) void runCommandRef.current(item.command);
    },
    [prewriteCommand, onDropResource],
  );
  // The catalogue in a ref: the menu reads it at open time, and a dependency would rebuild every pane's onContextMenu.
  const cmdCatalogue = useRef<CommandInfo[]>([]);
  cmdCatalogue.current = backendCmds;
  // …and the prefs beside it: the handler below has empty deps, so reading the state directly would pin the first render's.
  const cmdPrefs = useRef<CommandPrefs>({});
  cmdPrefs.current = commandPrefs;
  // …and the language, for the third time: the entries' descriptions are resolved when the menu opens.
  const cmdLocale = useRef(locale);
  cmdLocale.current = locale;
  const caretTcRef = useLatest(caret?.tc ?? null);
  const openContextMenu = useCallback(
    (ctx: MenuCtx, x: number, y: number) => {
      const items = contextMenu(
        withAmbient(ctx),
        cmdCatalogue.current,
        cmdPrefs.current,
        cmdLocale.current,
      );
      const names = shownNamers(docRef.current?.tracks ?? []);
      if (items.length)
        setMenu({ items, target: menuTarget(ctx, names), x, y });
      // The lane's resources join the menu when they arrive, if it is still that menu (placeResource.ts).
      if (ctx.kind === "track" || ctx.kind === "picture-lane")
        void resourceRows(ctx, caretTcRef.current).then((rows) => {
          const open = shell.getState().menu;
          if (rows.length && open && open.items === items)
            setMenu({ ...open, items: [...items, ...rows] });
        });
    },
    [setMenu, docRef, shell],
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
      if (items.length) setMenu({ items, target, x: at.x, y: at.y });
    },
    [setMenu],
  );
  return {
    setMenuHint,
    paletteOpenRef,
    prewriteCommand,
    pickMenuItem,
    describeStep,
    openNodeMenu,
  };
}
