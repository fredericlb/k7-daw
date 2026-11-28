// The two stores a pane under the shell reads, built bare for a mount test.

import { EngineStore } from "@studio/engine-browser/store";
import type { ReactNode } from "react";
import { ShellContexts } from "../state/ShellContexts";
import { createShellStore } from "../state/shellStore";

export function BareShell({ children }: { children: ReactNode }) {
  const shell = createShellStore({
    scope: "shell",
    frozen: false,
    impl: { current: null },
    settingsTab: "audio" as never,
    showHelp: false,
  });
  return (
    <ShellContexts shell={shell} engine={new EngineStore()}>
      {children}
    </ShellContexts>
  );
}
