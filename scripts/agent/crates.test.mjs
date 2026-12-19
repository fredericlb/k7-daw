// crates.test.mjs — every tracked Rust crate is covered by a check, and no check keeps a list of its own.
// Run: node --test scripts/agent/crates.test.mjs (gate.sh and lint:locks run it)
// What a reader gets wrong: a new crate is a member of the backend's or the browser's workspace, never a workspace of its own.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  BACKEND,
  BROWSER,
  DESKTOP,
  EXTRA,
  manifests,
  members,
  plan,
  planLines,
  ROOT,
  selection,
  workspaces,
} from "./crates.mjs";

const text = (f) => readFileSync(join(ROOT, f), "utf8");

test("each crate is a member of the backend's or the browser's workspace", () => {
  assert.deepEqual(
    workspaces(),
    [BACKEND, DESKTOP, BROWSER].sort(),
    "a workspace the checks do not run",
  );
  assert.deepEqual(
    workspaces().filter((d) => !existsSync(join(ROOT, d, "Cargo.lock"))),
    [],
    "a workspace needs its Cargo.lock",
  );
  // Cargo reads a lock and profiles at a workspace's root alone: a member's own would mislead.
  for (const dir of [...members(BACKEND), ...members(BROWSER)]) {
    assert.ok(!existsSync(join(ROOT, dir, "Cargo.lock")), dir);
    assert.doesNotMatch(text(`${dir}/Cargo.toml`), /^\[profile\./m, dir);
  }
});

test("the members and the extra rules name real crates", () => {
  const dirs = new Set(manifests());
  const named = [...members(BACKEND), ...members(BROWSER), DESKTOP];
  assert.ok(members(BACKEND).length > 0);
  assert.ok(members(BROWSER).length > 0);
  assert.deepEqual(
    [...named, ...Object.keys(EXTRA)].filter((d) => !dirs.has(d)),
    [],
  );
  assert.deepEqual(
    Object.keys(EXTRA).filter((d) => !members(BROWSER).includes(d)),
    [],
  );
});

test("the plan lints every `ts` feature and checks the wasm builds", () => {
  const { lint, wasm } = plan();
  assert.ok(lint.includes("song/ts"));
  assert.ok(lint.includes("waveform/encode"));
  assert.ok(wasm.some((w) => w.name === "song" && w.build));
});

test("a narrowed plan checks the named members alone, their own features and wasm builds with them", () => {
  const only = selection(["-p", "git-rules", "-p", "song"]);
  const p = plan(ROOT, only);
  assert.equal(p.select, "-p git-rules -p song");
  assert.ok(p.lint.includes("song/ts") && !p.lint.includes("verbs/ts"));
  assert.deepEqual(
    p.wasm.map((w) => w.name),
    ["song"],
  );
  assert.deepEqual(p.also, []);
  assert.match(planLines(p)[0], /^lint\|\|-p git-rules -p song --features /);
  assert.equal(selection([]), null);
  assert.equal(selection(["--workspace"]), null);
  assert.match(planLines()[1], /^test\|\|--workspace/);
});

test("a change to any browser crate runs the browser area", () => {
  for (const dir of members(BROWSER)) {
    const out = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { areasFor } from "./apps/k7-daw-engine/scripts/ci/areas.mjs"; console.log(areasFor([${JSON.stringify(`${dir}/src/lib.rs`)}]))`,
      ],
      { cwd: ROOT, encoding: "utf8" },
    );
    assert.match(out, /browser/, dir);
  }
});

test("the checks read the list instead of writing their own", () => {
  const readers = [
    "scripts/agent/mac-checks.sh",
    "scripts/agent/win-clippy.sh",
    "scripts/lint-rustfmt.sh",
    "scripts/check-cargo-locks.mjs",
    "apps/k7-daw-engine/scripts/ci/areas.mjs",
  ];
  for (const f of readers) {
    assert.match(text(f), /crates\.mjs/, f);
    assert.doesNotMatch(text(f), /apps\/k7-daw-wasm\/(?!verbs\/scripts)/, f);
  }
});
