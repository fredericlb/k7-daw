#!/usr/bin/env node
// check-cargo-locks.mjs — `npm run lint:locks`: each Rust workspace's Cargo.lock still pins every dependency.
// The desktop app links the backend's crates by path (docs/lints.md). Without cargo on the PATH it says so and passes.

import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { workspaces } from "./agent/crates.mjs";

const LOCKED = workspaces();

const probe = spawnSync("cargo", ["--version"], { encoding: "utf8" });
if (probe.error || probe.status !== 0) {
  console.log("lint:locks: no cargo on this machine, skipped");
  process.exit(0);
}

const stale = LOCKED.filter((dir) => {
  // cargo metadata writes target/.rustc_info.json; keep it out of the tree (gate.sh refuses one).
  const r = spawnSync(
    "cargo",
    ["metadata", "--locked", "--format-version", "1"],
    {
      cwd: dir,
      encoding: "utf8",
      maxBuffer: 256 << 20,
      env: {
        ...process.env,
        CARGO_TARGET_DIR: join(homedir(), ".cache", "k7-cargo-metadata"),
      },
    },
  );
  if (r.status === 0) return false;
  console.error(`lint:locks: ${dir}/Cargo.lock\n${r.stderr.trim()}`);
  return true;
});
if (stale.length) {
  console.error(
    "lint:locks: run `cargo metadata --format-version 1 >/dev/null` in each folder above and commit its Cargo.lock",
  );
  process.exit(1);
}
console.log(
  `lint:locks: ${LOCKED.length} Cargo.lock files pin their manifests`,
);
