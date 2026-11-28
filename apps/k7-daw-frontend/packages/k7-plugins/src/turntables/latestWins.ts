// latestWins.ts — writes that replace one another whole (the desk's document, the cue sheet): one in
// flight, and of those asked for meanwhile only the newest goes after it. Two in flight can land in
// either order and leave the older one standing. Writes under different keys do not replace each other.

export function latestWins<T>(
  send: (value: T) => Promise<unknown>,
  failed: (error: Error, value: T) => void = () => {},
  keyOf: (value: T) => string = () => "",
): (value: T) => void {
  const waiting = new Map<string, T>();
  let busy = false;
  const next = () => {
    const first = waiting.entries().next();
    if (first.done) {
      busy = false;
      return;
    }
    const [key, value] = first.value;
    waiting.delete(key);
    busy = true;
    // `then` first, so a send that throws rather than rejects frees the queue too.
    void Promise.resolve()
      .then(() => send(value))
      .catch((e: Error) => failed(e, value))
      .finally(next);
  };
  return (value) => {
    waiting.set(keyOf(value), value);
    if (!busy) next();
  };
}
