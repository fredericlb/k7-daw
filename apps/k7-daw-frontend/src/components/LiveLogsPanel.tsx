// LiveLogsPanel.tsx — the Logs panel on the shell's log store: the one subscriber to the lines.

import { type ComponentProps, useSyncExternalStore } from "react";
import type { LogStore } from "../logStore";
import { LogsPanel } from "./LogsPanel";

export function LiveLogsPanel({
  store,
  ...rest
}: { store: LogStore } & Omit<ComponentProps<typeof LogsPanel>, "lines">) {
  const lines = useSyncExternalStore(store.subscribe, store.lines);
  return <LogsPanel lines={lines} {...rest} />;
}
