// Runs one hook without a renderer (the repo holds no DOM environment): React's hooks are
// swapped for a slot list, and the hook re-runs while a setter changed something. Effects run
// after each pass, in order, with their cleanups. Use as `vi.mock("react", hookReact)`.

type Slot = {
  value?: unknown;
  deps?: unknown[];
  cleanup?: (() => void) | undefined;
};

let slots: Slot[] = [];
let at = 0;
let dirty = false;
let pending: (() => void)[] = [];

const same = (a?: unknown[], b?: unknown[]) =>
  !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

function slot(): Slot {
  slots[at] ??= {};
  return slots[at++];
}

function useState<T>(initial: T | (() => T)) {
  const s = slot();
  if (!("value" in s))
    s.value = typeof initial === "function" ? (initial as () => T)() : initial;
  const set = (next: T | ((cur: T) => T)) => {
    const value =
      typeof next === "function" ? (next as (cur: T) => T)(s.value as T) : next;
    if (Object.is(value, s.value)) return;
    s.value = value;
    dirty = true;
  };
  return [s.value as T, set] as const;
}

function useMemo<T>(make: () => T, deps: unknown[]): T {
  const s = slot();
  if (!same(s.deps, deps)) {
    s.value = make();
    s.deps = deps;
  }
  return s.value as T;
}

function useEffect(run: () => undefined | (() => void), deps?: unknown[]) {
  const s = slot();
  if (same(s.deps, deps)) return;
  s.deps = deps;
  pending.push(() => {
    s.cleanup?.();
    s.cleanup = run() ?? undefined;
  });
}

export const hooks = {
  useState,
  useMemo,
  useEffect,
  useLayoutEffect: useEffect,
  useCallback: <T>(fn: T, deps: unknown[]) => useMemo(() => fn, deps),
  useRef: <T>(initial: T) => useMemo(() => ({ current: initial }), []),
  useSyncExternalStore: <T>(
    subscribe: (cb: () => void) => () => void,
    get: () => T,
  ) => {
    useEffect(
      () =>
        subscribe(() => {
          dirty = true;
        }),
      [subscribe],
    );
    return get();
  },
};

export async function hookReact(original: () => Promise<unknown>) {
  return { ...((await original()) as object), ...hooks };
}

/** Mount `hook`; `current()` re-runs it until nothing is left to settle, then answers. */
export function renderHook<T>(hook: () => T) {
  slots = [];
  dirty = true;
  let last!: T;
  const current = (): T => {
    for (let pass = 0; dirty; pass++) {
      if (pass > 50) throw new Error("the hook never settles");
      dirty = false;
      at = 0;
      pending = [];
      last = hook();
      for (const run of pending) run();
    }
    return last;
  };
  current();
  return {
    current,
    /** Let promises land, then settle. */
    async settle(): Promise<T> {
      for (let i = 0; i < 5; i++) {
        await new Promise((r) => setTimeout(r, 0));
        current();
      }
      return current();
    },
    rerender(): T {
      dirty = true;
      return current();
    },
    unmount() {
      for (const s of slots) s.cleanup?.();
    },
  };
}
