// crates.mjs — the one list of the repo's Rust workspaces, read from the tracked Cargo.toml files (docs/rust-builds.md).
// `node scripts/agent/crates.mjs workspaces` prints their folders; `plan` prints how each standalone crate is checked.
// What a reader gets wrong: nothing lists a crate by hand; a new one is checked unless crates.test.mjs says it cannot be.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BACKEND = "apps/k7-daw-backend";
// Checked by win-clippy.sh, lint:rustfmt and lint:locks; mac-checks.sh leaves it out.
export const DESKTOP = "apps/k7-daw-desktop/src-tauri";

// What a manifest cannot say: wasm checks, feature sets beyond `ts`, a target folder of its own.
export const EXTRA = {
  [`${BACKEND}/packages/waveform`]: {
    lint: "--features encode",
    test: "--features encode",
    // Its cdylib's unhashed rlib would overwrite the one k7-wasm links (docs/rust-builds.md).
    target: "-waveform",
  },
  "apps/k7-daw-wasm/k7-wasm": { also: "--features verbs" },
  "apps/k7-daw-wasm/k7x": { wasm: "--lib" },
  "apps/k7-daw-wasm/song": { wasm: "--no-default-features", build: true },
  "apps/k7-daw-wasm/song-edit": { wasm: "--lib", build: true },
};

const read = (root, dir, file) => readFileSync(join(root, dir, file), "utf8");

// The text of one `[name]` table of a manifest.
const table = (text, name) =>
  text.split(`\n[${name}]\n`)[1]?.split(/\n\[/)[0] ?? "";

export function manifests(root = ROOT) {
  return execFileSync(
    "git",
    [
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      "Cargo.toml",
      "*/Cargo.toml",
    ],
    { cwd: root, encoding: "utf8" },
  )
    .split("\n")
    .filter((f) => f && existsSync(join(root, f)))
    .map((f) => posix.dirname(f));
}

export function backendMembers(root = ROOT) {
  const list = read(root, BACKEND, "Cargo.toml").match(
    /^members\s*=\s*\[([^\]]*)\]/m,
  );
  return [...(list?.[1] ?? "").matchAll(/"([^"]+)"/g)].map(
    (m) => `${BACKEND}/${m[1]}`,
  );
}

// Every manifest that is not a member of the backend's workspace is a workspace of its own.
export function workspaces(root = ROOT) {
  const members = new Set(backendMembers(root));
  return manifests(root)
    .filter((d) => !members.has(d))
    .sort();
}

// The workspaces checked one by one: all but the backend and the desktop app.
export const standalone = (root = ROOT) =>
  workspaces(root).filter((d) => d !== BACKEND && d !== DESKTOP);

export function plan(root = ROOT) {
  return standalone(root).map((dir) => {
    const features = table(`\n${read(root, dir, "Cargo.toml")}`, "features");
    const x = EXTRA[dir] ?? {};
    return {
      dir,
      target: x.target ?? "",
      lint: x.lint ?? (/^ts\s*=/m.test(features) ? "--features ts" : ""),
      test: x.test ?? "",
      also: x.also ?? "",
      wasm: x.wasm ?? "",
      build: x.build ? "1" : "",
    };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const what = process.argv[2];
  if (what === "workspaces") console.log(workspaces().join("\n"));
  else if (what === "plan")
    for (const p of plan())
      console.log(
        [p.dir, p.target, p.lint, p.test, p.also, p.wasm, p.build].join("|"),
      );
  else {
    console.error("usage: crates.mjs workspaces|plan");
    process.exit(2);
  }
}
