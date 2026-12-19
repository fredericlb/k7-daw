// crates.mjs — the one list of the repo's Rust workspaces and their members, read from the tracked Cargo.toml files (docs/rust-builds.md).
// `node scripts/agent/crates.mjs workspaces` prints their folders; `plan [-p a -p b …]` prints how the browser's workspace is checked,
// over the whole workspace or only the named members (mac-checks.sh --narrow passes affected-crates.mjs's list).
// What a reader gets wrong: nothing lists a crate by hand; a new one is checked once a workspace names it as a member.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BACKEND = "apps/k7-daw-backend";
// The crates that build for the browser, and `waveform`, which one of them links.
export const BROWSER = "apps/k7-daw-wasm";
// Checked by win-clippy.sh, lint:rustfmt and lint:locks; mac-checks.sh leaves it out.
export const DESKTOP = "apps/k7-daw-desktop/src-tauri";

// What a manifest cannot say about a browser member: feature sets beyond `ts`, a second test run, the wasm checks.
export const EXTRA = {
  [`${BACKEND}/packages/waveform`]: { features: ["encode"] },
  [`${BROWSER}/k7-wasm`]: { also: "verbs" },
  [`${BROWSER}/k7x`]: { wasm: "--lib" },
  [`${BROWSER}/song`]: { wasm: "--no-default-features", build: true },
  [`${BROWSER}/song-edit`]: { wasm: "--lib", build: true },
};

const read = (root, dir, file) => readFileSync(join(root, dir, file), "utf8");

// The text of one `[name]` table of a manifest.
const table = (text, name) =>
  `\n${text}`.split(`\n[${name}]\n`)[1]?.split(/\n\[/)[0] ?? "";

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

/** The folders a workspace's manifest names as members, from the repo root. */
export function members(workspace, root = ROOT) {
  const list = read(root, workspace, "Cargo.toml").match(
    /^members\s*=\s*\[([^\]]*)\]/m,
  );
  return [...(list?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) =>
    posix.join(workspace, m[1]),
  );
}

// Every manifest that is no member of the backend's or the browser's workspace is a workspace of its own.
export function workspaces(root = ROOT) {
  const inside = new Set([
    ...members(BACKEND, root),
    ...members(BROWSER, root),
  ]);
  return manifests(root)
    .filter((d) => !inside.has(d))
    .sort();
}

const packageName = (root, dir) =>
  table(read(root, dir, "Cargo.toml"), "package").match(
    /^name\s*=\s*"([^"]+)"/m,
  )?.[1];

/** One run over the browser workspace (or the `only` members) for clippy and one for the tests, then what a member needs on its own. */
export function plan(root = ROOT, only = null) {
  const lint = [];
  const test = [];
  const also = [];
  const wasm = [];
  for (const dir of members(BROWSER, root)) {
    const name = packageName(root, dir);
    if (only && !only.has(name)) continue;
    const features = table(read(root, dir, "Cargo.toml"), "features");
    const x = EXTRA[dir] ?? {};
    if (/^ts\s*=/m.test(features)) lint.push(`${name}/ts`);
    for (const f of x.features ?? []) {
      lint.push(`${name}/${f}`);
      test.push(`${name}/${f}`);
    }
    if (x.also) also.push({ name, features: x.also });
    if (x.wasm) wasm.push({ name, flags: x.wasm, build: x.build === true });
  }
  const select = only
    ? [...only].sort().map((n) => `-p ${n}`)
    : ["--workspace"];
  return { select: select.join(" "), lint, test, also, wasm };
}

/** The member names of a `-p a -p b` list, or null for the whole workspace. */
export function selection(args) {
  if (!args.length || args.includes("--workspace")) return null;
  return new Set(args.filter((_a, i) => args[i - 1] === "-p"));
}

/** The plan as the shell reads it: `kind|package|cargo flags|build`. */
export function planLines(p = plan()) {
  const features = (list) =>
    list.length ? `--features ${list.join(",")}` : "";
  const sel = p.select ?? "--workspace";
  return [
    `lint||${`${sel} ${features(p.lint)}`.trim()}|`,
    `test||${`${sel} ${features(p.test)}`.trim()}|`,
    ...p.also.map((a) => `also|${a.name}|--features ${a.features}|`),
    ...p.wasm.map((w) => `wasm|${w.name}|${w.flags}|${w.build ? "1" : ""}`),
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const what = process.argv[2];
  if (what === "workspaces") console.log(workspaces().join("\n"));
  else if (what === "plan")
    console.log(
      planLines(plan(ROOT, selection(process.argv.slice(3)))).join("\n"),
    );
  else {
    console.error("usage: crates.mjs workspaces|plan");
    process.exit(2);
  }
}
