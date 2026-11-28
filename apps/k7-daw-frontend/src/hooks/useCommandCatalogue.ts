// useCommandCatalogue.ts — the backend's command catalogue and this person's layer over it
// (commandPrefs.ts), both asked again until they answer. The shell and a device surface share it.

import { showToast } from "@studio/project-shell/toast";
import { useEffect, useState } from "react";
import { api, engines } from "../api";
import type { CommandPrefs } from "../commandPrefs";
import { commandPrefsSync } from "../commandPrefsSync";
import { m } from "../paraglide/messages.js";
import { retrying } from "../retrying";
import type { CommandInfo } from "../types";

const fail = (message: string, retry?: () => void) =>
  showToast({
    message,
    variant: "error",
    action: retry && { label: m["pane.retry"](), onClick: retry },
  });

export function useCommandCatalogue() {
  const [backendCmds, setBackendCmds] = useState<CommandInfo[]>([]);
  const [commandPrefs, setCommandPrefs] = useState<CommandPrefs>({});
  const [sync] = useState(() =>
    commandPrefsSync({
      read: async () =>
        ((await engines.prefs()) as { commands?: CommandPrefs }).commands ?? {},
      write: (commands) => engines.patchPrefs({ commands }),
      apply: setCommandPrefs,
      unread: () => fail(m["cmds.unread"]()),
      failed: (e, retry) =>
        fail(m["cmds.saveFailed"]({ message: e.message }), retry),
    }),
  );
  useEffect(() => {
    const stopCommands = retrying(() => api.commands().then(setBackendCmds));
    // Said once: the later attempts are silent, and success shows by itself.
    const stopPrefs = retrying(sync.load, (e, attempt) => {
      if (attempt === 1) fail(m["cmds.loadFailed"]({ message: e.message }));
    });
    return () => {
      stopCommands();
      stopPrefs();
    };
  }, [sync]);
  return { backendCmds, commandPrefs, saveCommandPrefs: sync.save };
}
