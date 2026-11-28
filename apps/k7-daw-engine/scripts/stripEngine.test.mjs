import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { stripEngine } from "./stripEngine.mjs";

test("the symbols come from the build, then the staged copy is stripped", () => {
  const symbols = mkdtempSync(join(tmpdir(), "k7-symbols-"));
  const calls = [];
  try {
    const dsym = stripEngine({
      built: "/build/k7-runtime",
      staged: "/out/bin/k7-runtime",
      symbols,
      run: (cmd, args) => calls.push([cmd, ...args]),
    });
    assert.equal(dsym, join(symbols, "k7-runtime.dSYM"));
    assert.deepEqual(calls, [
      ["dsymutil", "/build/k7-runtime", "-o", dsym],
      ["strip", "-x", "/out/bin/k7-runtime"],
    ]);
  } finally {
    rmSync(symbols, { recursive: true, force: true });
  }
});
