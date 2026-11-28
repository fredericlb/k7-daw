// serviceEnv.test.mjs — env.yaml read for one service: its section over `common`.
// Run by the desktop app's workspace, which runs this folder's tests (apps/k7-daw-desktop/package.json).

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadServiceEnv } from "./serviceEnv.mjs";

test("a service's section layers over common, as strings, nulls dropped", () => {
  const dir = mkdtempSync(join(tmpdir(), "k7-env-"));
  try {
    const file = join(dir, "env.yaml");
    writeFileSync(
      file,
      "common:\n  A: one\n  B: two\nk7-front:\n  B: 8787\n  C: true\n  A2:\n",
    );
    assert.deepEqual(loadServiceEnv("k7-front", file), {
      A: "one",
      B: "8787",
      C: "true",
    });
    assert.deepEqual(loadServiceEnv("nope", file), { A: "one", B: "two" });
    assert.deepEqual(loadServiceEnv("k7-front", join(dir, "absent.yaml")), {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
