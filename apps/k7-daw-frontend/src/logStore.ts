// logStore.ts — the Logs panel's lines as an external store: a line per command, engine message and
// toast would re-render whatever held them as state, so the panel reads the lines and the shell the
// problem count alone (docs/shell.md).

import type { LogLine } from "./components/LogsPanel";
import { isProblemLine } from "./logProblems";

const KEPT = 500;

export function logStore() {
  let lines: LogLine[] = [];
  let problems = 0;
  const listeners = new Set<() => void>();
  const set = (next: LogLine[]) => {
    lines = next;
    problems = next.filter(isProblemLine).length;
    for (const l of listeners) l();
  };
  return {
    push: (kind: LogLine["kind"], text: string) =>
      set([...lines, { t: Date.now(), kind, text }].slice(-KEPT)),
    clear: () => set([]),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    lines: () => lines,
    problems: () => problems,
  };
}

export type LogStore = ReturnType<typeof logStore>;
