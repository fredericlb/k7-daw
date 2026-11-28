// serviceEnv.mjs — a service's settings out of env.yaml: `common`, then the service's own section, as strings.
// What a reader gets wrong: a missing file or section answers {}, and a null value is "not set".

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse } from "yaml";

/** The nearest `env.yaml` walking up from `from`. */
function findEnvFile(from = process.cwd()) {
  let dir = resolve(from);
  for (;;) {
    const candidate = join(dir, "env.yaml");
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** `common` + `service` from `file`, or from the nearest env.yaml when none is named. */
export function loadServiceEnv(service, file) {
  const path = file ?? findEnvFile();
  if (!path || !existsSync(path)) return {};
  const doc = parse(readFileSync(path, "utf8")) ?? {};
  const out = {};
  for (const [k, v] of Object.entries({ ...doc.common, ...doc[service] })) {
    // YAML is typed and an environment is not: 8787 and "8787" are one value.
    if (v !== null && v !== undefined) out[k] = String(v);
  }
  return out;
}
