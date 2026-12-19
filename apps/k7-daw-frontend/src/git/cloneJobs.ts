// cloneJobs.ts — the clones the backend runs, mirrored into the download manager and followed to their end.
// What a reader gets wrong: the clone is the backend's job, so leaving or reloading the page loses nothing; the poll
// runs only while a clone does, and anything that holds the account's transport may start it (docs/git.md).

import { type Download, syncDownloads } from "@studio/http-client/downloads";
import type { CloneJob } from "@studio/k7-wasm/types";
import { m } from "../paraglide/messages.js";
import { type GitTransport, git } from "./gitApi";

const PREFIX = "clone:";
const EVERY_MS = 1000;
/** Reads that fail in a row before the poll gives up until the next start. */
const MISSES = 5;
const MB = 1e6;

let following = false;
/** A start asked while the poll was ending: it reads once more instead of stopping. */
let again = false;
/** Ended jobs already handed to the manager: the backend keeps listing them a few seconds. */
const ended = new Set<string>();
const landed = new Set<(name: string) => void>();

export const cloneKey = (name: string) => `${PREFIX}${name}`;

const busy = (j: CloneJob) => j.state === "running" || j.state === "waiting";

/** What the clone is at, in a sentence. */
function detail(j: CloneJob): string {
  if (j.state === "waiting")
    return m["git.cloneWaiting"]({ attempt: j.attempt + 1 });
  if (j.phase === "connect") return m["git.cloneConnect"]();
  if (j.phase === "objects")
    return m["git.cloneObjects"]({ done: j.done, total: j.total || "?" });
  if (j.phase === "checkout")
    return m["git.cloneCheckout"]({ done: j.done, total: j.total || "?" });
  return m["git.cloneFiles"]({
    done: (j.done / MB).toFixed(0),
    total: (j.total / MB).toFixed(0),
  });
}

/** The manager's row for a job. */
export function cloneRow(j: CloneJob): Download {
  return {
    key: cloneKey(j.name),
    kind: "workspace",
    label: j.name,
    phase: busy(j) ? "running" : j.state === "done" ? "done" : "failed",
    received: j.done,
    total: j.total || undefined,
    detail: busy(j) ? detail(j) : undefined,
    error: j.error ?? undefined,
  };
}

/** Told the name of each clone that lands while the page follows it. */
export function onCloneLanded(fn: (name: string) => void): () => void {
  landed.add(fn);
  return () => landed.delete(fn);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Follows the account's clones until none runs; a second call while it follows does nothing. */
export function followClones(t: GitTransport): void {
  again = true;
  if (following) return;
  following = true;
  void (async () => {
    let misses = 0;
    try {
      while (misses < MISSES) {
        again = false;
        const jobs = await git.cloneJobs(t).then(
          (a) => a.jobs,
          () => null,
        );
        if (!jobs) {
          misses++;
          await sleep(EVERY_MS);
          continue;
        }
        misses = 0;
        const fresh = jobs.filter((j) => busy(j) || !ended.has(j.name));
        syncDownloads(PREFIX, fresh.map(cloneRow));
        for (const j of fresh)
          if (!busy(j)) {
            ended.add(j.name);
            if (j.state === "done") for (const fn of landed) fn(j.name);
          } else ended.delete(j.name);
        if (!jobs.some(busy) && !again) return;
        await sleep(EVERY_MS);
      }
    } finally {
      following = false;
    }
  })();
}
