// commandPrefsSync.ts — the command preferences between the page and the account. Nothing is written
// until the stored document has been read: a Save over an unread one would replace it with defaults.
// Writes go one at a time, in the order they were asked for. See docs/shell.md.

import type { CommandPrefs } from "./commandPrefs";

export interface CommandPrefsIo {
  read: () => Promise<CommandPrefs>;
  write: (prefs: CommandPrefs) => Promise<unknown>;
  /** The document the page now shows. */
  apply: (prefs: CommandPrefs) => void;
  /** A Save refused because nothing was read yet. */
  unread: () => void;
  /** A write that did not land; `retry` writes the newest document again. */
  failed: (error: Error, retry: () => void) => void;
}

export function commandPrefsSync(io: CommandPrefsIo) {
  let read = false;
  let latest: CommandPrefs = {};
  let writes: Promise<unknown> = Promise.resolve();
  const write = () => {
    const doc = latest;
    writes = writes
      .then(() => io.write(doc))
      .catch((e: Error) => io.failed(e, write));
    return writes;
  };
  return {
    /** Rejects when the document cannot be read; the caller asks again. */
    load: async () => {
      const prefs = await io.read();
      if (read) return;
      read = true;
      latest = prefs;
      io.apply(prefs);
    },
    save: (next: CommandPrefs): Promise<unknown> => {
      if (!read) {
        io.unread();
        return Promise.resolve();
      }
      latest = next;
      io.apply(next);
      return write();
    },
  };
}
