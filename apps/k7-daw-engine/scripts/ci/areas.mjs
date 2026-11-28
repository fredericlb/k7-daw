// areas.mjs — prints which Rust areas a branch touched since `main`, as words: `backend`, `browser`, both or none.
// The base is K7_AREAS_BASE (the gate sets it), else local main (docs/rust-builds.md).
// What a reader gets wrong: when the base cannot be fetched or read, it prints both; skipping on a doubt is never the answer.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { BROWSER, members } from "../../../../scripts/agent/crates.mjs";

const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
const BOTH = "backend browser";
// What makes every area run: the checks' own scripts and the build's configuration.
const ALL = [
  "apps/k7-daw-engine/scripts/sccache.mjs",
  "apps/k7-daw-engine/scripts/ci/areas.mjs",
  "scripts/agent/crates.mjs",
  "scripts/agent/mac-checks.sh",
  "rust-toolchain",
];

export function areasFor(files) {
  const browser = [BROWSER, ...members(BROWSER)].map((dir) => `${dir}/`);
  // The backend links the song crate, so a browser change also runs the backend.
  const backend = ["apps/k7-daw-backend/", "package-lock.json", ...browser];
  const hit = (prefixes) =>
    files.some((f) => prefixes.some((p) => f === p || f.startsWith(p)));
  if (hit(ALL)) return BOTH;
  return [hit(backend) && "backend", hit(browser) && "browser"]
    .filter(Boolean)
    .join(" ");
}

function changed() {
  try {
    const base = git("merge-base", "HEAD", process.env.K7_AREAS_BASE ?? "main");
    // Against the working tree, so a local run counts what is not committed yet; a clean checkout is the same either way.
    return git("diff", "--name-only", base).split("\n").filter(Boolean);
  } catch {
    return null;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = changed();
  console.log(files === null ? BOTH : areasFor(files));
}
