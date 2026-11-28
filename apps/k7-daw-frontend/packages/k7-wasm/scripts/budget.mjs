// budget.mjs — the size k7Wasm.wasm may not pass, checked by the module's build, its test and lint:generated.
// A reader would get wrong that raising it is free: every first load downloads the module and the precache refuses 16 MiB.

/** The bound, in bytes: raised only on purpose, with what grew named in the commit. */
export const BUDGET = 11 * 1024 * 1024;

/** Why `bytes` is refused, or null. */
export const overBudget = (bytes) =>
  bytes > BUDGET
    ? `k7Wasm.wasm is ${bytes} bytes, past its budget of ${BUDGET} (apps/k7-daw-frontend/packages/k7-wasm/scripts/budget.mjs)`
    : null;
