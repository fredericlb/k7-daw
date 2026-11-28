// metronomeToggle.ts — the metronome's optimistic flip: the icon changes at once, the document decides
// when it arrives, and a command that did not go through takes the flip back (no new document follows).

export function flipMetronome(
  /** What the icon shows now. */
  on: boolean,
  show: (optimistic: boolean | null) => void,
  run: (line: string, outcome: { ok: boolean }) => Promise<void>,
): Promise<void> {
  show(!on);
  const outcome = { ok: false };
  return run("transport metronome", outcome).then(() => {
    if (!outcome.ok) show(null);
  });
}
