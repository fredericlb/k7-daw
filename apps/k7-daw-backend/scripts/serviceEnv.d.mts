// serviceEnv.d.mts — the types of serviceEnv.mjs, which the e2e suite imports from TypeScript.
// What a reader gets wrong: it is written by hand beside the module, so a change to one is a change to both.

export function loadServiceEnv(
  service: string,
  file?: string,
): Record<string, string>;
