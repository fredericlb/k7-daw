// useCommandRunner.ts — `runCommand`, the one road every command takes: the shell's own first, else
// the file service's, whose answer is said, logged, seeded into the graph cache and reloaded from.
// It must keep ONE identity across renders: the panes are memoised on it.

import type { ChangedFile } from "@studio/k7-wasm/edit";
import { type PendingEdit, pendingOf } from "@studio/k7-wasm/edit";
import type { CommandJournal } from "@studio/project-shell/project";
import { showToast } from "@studio/project-shell/toast";
import { useQueryClient } from "@tanstack/react-query";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { api } from "../api";
import type { PaletteCommand } from "../components/CommandBar";
import { firstTimeFor, givesChannel, hasAudibleInput } from "../headphonesHint";
import type { SetStatus } from "../hooks/useLogs";
import type { MidiControlApi } from "../hooks/useMidiControl";
import { noteRevision } from "../hooks/useRevision";
import { chainRefFromCreate, wireCommand } from "../nodeInsert";
import { commandNameOf } from "../palette";
import { m } from "../paraglide/messages.js";
import type { PendingNode } from "../pendingNode";
import { SHELL_SCOPE } from "../queries/client";
import { graphQuery, seedGraph } from "../queries/graph";
import { rememberCommand } from "../recentCommands";
import type { WebProject, WorkspaceInfo } from "../types";
import type { PendingWire } from "./useGraphActions";

interface UseCommandRunnerDeps {
  chainsMidiRef: RefObject<MidiControlApi | null>;
  docRef: RefObject<WebProject | null>;
  graphOnScreenRef: RefObject<boolean>;
  landedRef: RefObject<Set<number>>;
  paletteRef: RefObject<PaletteCommand[]>;
  pendingInsert: RefObject<PendingNode | null>;
  pendingSeq: RefObject<number>;
  pendingWire: RefObject<PendingWire | null>;
  pushLog: (
    kind: "cmd" | "engine" | "error" | "file" | "info" | "refused",
    text: string,
  ) => void;
  reloadKeyRef: RefObject<number>;
  reloadWith: (changed: ChangedFile[] | undefined) => void;
  runCommandRef: RefObject<
    (
      line: string,
      outcome?: { ok: boolean } | undefined,
      journal?: CommandJournal | undefined,
    ) => Promise<void>
  >;
  runLocalCommand: (s: string) => boolean;
  setOrganizeKey: Dispatch<SetStateAction<number>>;
  setPendingGroups: Dispatch<
    SetStateAction<{ id: number; edits: PendingEdit[] }[]>
  >;
  setRefusal: (text: string) => void;
  setStatus: SetStatus;
  ws: WorkspaceInfo | null;
}

export function useCommandRunner(d: UseCommandRunnerDeps) {
  const {
    chainsMidiRef,
    docRef,
    graphOnScreenRef,
    landedRef,
    paletteRef,
    pendingInsert,
    pendingSeq,
    pendingWire,
    pushLog,
    reloadKeyRef,
    reloadWith,
    runCommandRef,
    runLocalCommand,
    setOrganizeKey,
    setPendingGroups,
    setRefusal,
    setStatus,
    ws,
  } = d;
  // The arrow a module is being created on while the command RUNS — the narrower window the canvas draws a placeholder for.
  const [insertingAt, setInsertingAt] = useState<PendingNode | null>(null);
  // The graph a writing command handed back goes into the cache, drawn instead of fetched (queries/graph.ts).
  const queryClient = useQueryClient();
  // The open project, for the headphones hint, which says itself once per project (headphonesHint.ts).
  const activeProjectRef = useRef<string | null>(null);
  activeProjectRef.current = ws?.activeProject ?? null;
  const warnHeadphones = useCallback(() => {
    const p = activeProjectRef.current;
    if (!p || !firstTimeFor(p)) return;
    showToast({ message: m["live.headphones"](), duration: 0 });
  }, []);
  // …and on opening a project whose input is ALREADY audible: one graph read per project, not per poll.
  useEffect(() => {
    const p = ws?.activeProject;
    if (!p) return;
    let live = true;
    void queryClient
      .fetchQuery(graphQuery(SHELL_SCOPE, reloadKeyRef.current))
      .then((g) => live && hasAudibleInput(g) && warnHeadphones())
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [ws?.activeProject, warnHeadphones, queryClient]);
  // Every command comes through here; `outcome`, when given, is told whether the line WENT THROUGH, and `journal` how it is undone.
  const runCommand = useCallback(
    async (
      line: string,
      outcome?: { ok: boolean },
      journal?: CommandJournal,
    ): Promise<void> => {
      if (!line.trim()) return;
      // A pending MIDI learn waits for a control OR the next command, whichever comes first — see docs/midi.md.
      if (chainsMidiRef.current?.learning) chainsMidiRef.current.cancelLearn();
      const s = line.trim();
      pushLog("cmd", `› ${s}`);
      // A live input given a channel is heard at once: say headphones before the speakers find the mic (headphonesHint.ts).
      if (givesChannel(s)) warnHeadphones();
      // Here rather than in the bar, because EVERY command passes here; through a ref, so a rebuilt catalogue does not rebuild this.
      rememberCommand(commandNameOf(s, paletteRef.current));
      if (runLocalCommand(s)) return;
      // CONSUMED, not just read: only the command that follows the pick is an insert, or a later one draws on that stale arrow.
      const willInsert = pendingInsert.current;
      pendingInsert.current = null;
      if (willInsert) setInsertingAt(willInsert);
      // …and where the node that line creates should GO, consumed the same way: it belongs to THIS line and no later one.
      const wire = pendingWire.current;
      pendingWire.current = null;
      const madeRef = wire ? chainRefFromCreate(s) : null;
      // A one-shot line shows what it does NOW; a refusal takes it back, the next document makes it true.
      const doc = docRef.current;
      const edits = doc
        ? pendingOf(s, doc.timeSigNumerator, doc.timeSigDenominator)
        : [];
      const groupId = ++pendingSeq.current;
      if (edits.length) setPendingGroups((g) => [...g, { id: groupId, edits }]);
      const settle = (ok: boolean) => {
        if (!edits.length) return;
        if (ok) landedRef.current.add(groupId);
        else setPendingGroups((g) => g.filter((x) => x.id !== groupId));
      };
      try {
        // The graph only when a view of it is on screen: a hidden ChainsTab asks for it when it is shown again.
        const send = () =>
          api.command(s, {
            want: graphOnScreenRef.current ? ["graph"] : [],
            journal,
          });
        const { output, refused, graph, rev, changed } = await send();
        // A refusal is neither a success nor a failure, so it gets its own channel rather than being recorded as the first.
        const said = output.length
          ? output.join("  ·  ")
          : m["status.ran"]({ line: s });
        if (refused) setRefusal(said);
        else setStatus(said);
        // What a command said ("copied 1 event(s)") is a toast; the bare "Ran: …" echo is not worth one, nor a `quiet:` command's success.
        // A command that went through is seen in what changed; only a refusal is a toast (docs/toast.md).
        if (output.length && refused)
          showToast({ message: said, variant: "warning" });
        settle(!refused);
        for (const o of output) pushLog(refused ? "refused" : "info", o);
        // The graph the service built while we waited — the answer for the reload below, so for the NEXT key.
        if (graph)
          seedGraph(queryClient, SHELL_SCOPE, reloadKeyRef.current + 1, graph);
        // The token this command produced, adopted BEFORE the reload it pairs with, so the `/revision` tick does not redo it — see `RevisionPoller.note`.
        if (rev) noteRevision(rev);
        /** …and the reload, carrying the files this command wrote — `undefined`, from a service that could not diff, still means everything. */
        reloadWith(changed);
        // The picker's second half, folded into the first's undo step (docs/chainsGraph.md) — never after a refusal, which it would bury.
        const after =
          !refused && madeRef && wire
            ? wireCommand(madeRef, wire.at, wire.spawn)
            : null;
        if (after) await runCommandRef.current(after, undefined, "join");
        // The one reorganizing verb: the graph hosts drop their held positions with the same reload that drops the pins.
        if (s === "graph organize") setOrganizeKey((k) => k + 1);
        if (outcome) outcome.ok = !refused;
      } catch (e) {
        settle(false);
        setStatus(
          m["status.commandFailed"]({ message: (e as Error).message }),
          "error",
        );
      } finally {
        // The placeholder comes down in the same update that carries the new graph, so the two swap in one frame.
        if (willInsert) setInsertingAt(null);
      }
    },
    [pushLog, runLocalCommand, warnHeadphones, queryClient],
  );
  runCommandRef.current = runCommand;
  return { insertingAt, queryClient, runCommand };
}
