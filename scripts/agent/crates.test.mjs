// crates.test.mjs — every tracked Rust crate is covered by a check, and no check keeps a list of its own.
// Run: node --test scripts/agent/crates.test.mjs (gate.sh and lint:locks run it)
// What a reader gets wrong: a crate outside the backend's members needs only its own Cargo.lock to be picked up.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  BACKEND,
  backendMembers,
  DESKTOP,
  EXTRA,
  manifests,
  plan,
  ROOT,
  standalone,
  workspaces,
} from "./crates.mjs";

const text = (f) => readFileSync(join(ROOT, f), "utf8");

test("each crate is a backend member or a workspace with its own lock", () => {
  const members = new Set(backendMembers());
  const covered = new Set([
    BACKEND,
    DESKTOP,
    ...members,
    ...plan().map((p) => p.dir),
  ]);
  assert.deepEqual(
    manifests().filter((d) => !covered.has(d)),
    [],
    "covered by none",
  );
  assert.deepEqual(
    workspaces().filter((d) => !existsSync(join(ROOT, d, "Cargo.lock"))),
    [],
    "a crate outside the backend's members needs its own Cargo.lock",
  );
  // A workspace's own members would be checked by none of these commands: only the backend has any.
  assert.deepEqual(
    standalone().filter((d) => /^members\s*=/m.test(text(`${d}/Cargo.toml`))),
    [],
  );
});

test("the backend's members and the extra rules name real crates", () => {
  const dirs = new Set(manifests());
  const named = [...backendMembers(), ...Object.keys(EXTRA), DESKTOP];
  assert.ok(backendMembers().length > 0);
  assert.deepEqual(
    named.filter((d) => !dirs.has(d)),
    [],
  );
});

test("a change to any standalone crate runs the browser area", () => {
  for (const dir of standalone()) {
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
