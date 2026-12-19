// CloneProgress.tsx — the Clone page once its clone runs: the step, a bar, and the word that leaving loses nothing.
// It reads the download manager's row, the one place the backend's job is mirrored (cloneJobs.ts).

import {
  downloadsSnapshot,
  subscribeDownloads,
} from "@studio/http-client/downloads";
import { Progress } from "@studio/ui/progress";
import { useEffect, useSyncExternalStore } from "react";
import { m } from "../paraglide/messages.js";
import { cloneKey } from "./cloneJobs";

export function CloneProgress({
  name,
  onFailed,
}: {
  name: string;
  /** The clone ended in a failure: the form comes back with its sentence. */
  onFailed: (error: string) => void;
}) {
  const all = useSyncExternalStore(subscribeDownloads, downloadsSnapshot);
  const d = all.find((x) => x.key === cloneKey(name));
  const failed = d?.phase === "failed";
  const error = failed ? (d?.error ?? m["downloads.failed"]()) : null;
  useEffect(() => {
    if (error !== null) onFailed(error);
  }, [error, onFailed]);
  const pct =
    d?.phase === "running" && d.total
      ? Math.min(100, ((d.received ?? 0) / d.total) * 100)
      : d?.phase === "done"
        ? 100
        : undefined;
  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      <p className="type-secondary">{d?.detail ?? m["git.cloneConnect"]()}</p>
      <Progress value={pct} label={name} />
      <p className="text-fg-3 type-secondary">{m["git.cloneLeave"]()}</p>
    </div>
  );
}
