// retrying.ts — a read asked again until it answers, the pause doubling up to a ceiling; the returned
// function gives up. For the things read once at mount that the page cannot do without.

const FIRST_MS = 500;
const CEILING_MS = 15_000;

/** Run `read` until it resolves; `onFail` hears each refusal with its 1-based attempt. */
export function retrying(
  read: () => Promise<unknown>,
  onFail?: (error: Error, attempt: number) => void,
): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  const go = () => {
    if (stopped) return;
    read().catch((e: Error) => {
      if (stopped) return;
      attempt += 1;
      onFail?.(e, attempt);
      timer = setTimeout(
        go,
        Math.min(FIRST_MS * 2 ** (attempt - 1), CEILING_MS),
      );
    });
  };
  go();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
