// useCommandCatalogue.ts — the backend's command catalogue, asked again until it answers.
// The shell and a device surface share it.

import { useEffect, useState } from "react";
import { api } from "../api";
import { retrying } from "../retrying";
import type { CommandInfo } from "../types";

export function useCommandCatalogue() {
  const [backendCmds, setBackendCmds] = useState<CommandInfo[]>([]);
  useEffect(() => retrying(() => api.commands().then(setBackendCmds)), []);
  return { backendCmds };
}
