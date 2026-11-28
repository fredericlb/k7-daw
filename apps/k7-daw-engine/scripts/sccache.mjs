// sccache.mjs — finds sccache and gives the environment that sends a build's rustc through it.
// Never required: a machine without sccache builds uncached and says so once.
// The trap: a server keeps the folder and size it was started with, so each use has its own port (docs/rust-builds.md).
// `node apps/k7-daw-engine/scripts/sccache.mjs <use>` prints the variables as KEY=VALUE lines, for the .cmd steps and the sh loops that read lines.
// `--export` prints `export KEY='VALUE'` instead, for `eval`: a bare KEY=VALUE through eval sets shell variables cargo never sees.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const windows = process.platform === "win32";

// Each use keeps sccache's own folder and default port; the size is the one docs/rust-builds.md gives it.
const USES = {
  dev: { size: "10G" },
  // An agent's builds: dev's cache, a fixed share of the cores, and no debugger's debug info (docs/rust-builds.md).
  agent: {
    size: "10G",
    extra: {
      CARGO_BUILD_JOBS: "4",
      NEXTEST_TEST_THREADS: "8",
      CARGO_PROFILE_DEV_DEBUG: "line-tables-only",
    },
  },
};

/** sccache's path: the PATH, then WinGet's package folder, then Homebrew's and cargo's bins. */
function findSccache() {
  const where = spawnSync(windows ? "where" : "which", ["sccache"], {
    encoding: "utf8",
  });
  const onPath =
    where.status === 0 ? where.stdout.split(/\r?\n/)[0].trim() : "";
  if (onPath) return onPath;
  const winget = join(
    process.env.LOCALAPPDATA ?? "",
    "Microsoft",
    "WinGet",
    "Packages",
  );
  const pkg =
    windows && existsSync(winget)
      ? readdirSync(winget).find((d) => d.startsWith("Mozilla.sccache"))
      : undefined;
  const candidates = [
    ...(pkg
      ? readdirSync(join(winget, pkg)).map((d) =>
          join(winget, pkg, d, "sccache.exe"),
        )
      : []),
    ...(windows ? [] : ["/opt/homebrew/bin/sccache", "/usr/local/bin/sccache"]),
    join(homedir(), ".cargo", "bin", windows ? "sccache.exe" : "sccache"),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

/** The variables that put <use>'s builds through sccache, and its `extra` always; an RUSTC_WRAPPER already set wins. */
export function sccacheEnv(use, { log = console.log, env = process.env } = {}) {
  const spec = USES[use];
  if (!spec) throw new Error(`sccache.mjs: no use "${use}"`);
  const extra = spec.extra ?? {};
  if (env.RUSTC_WRAPPER !== undefined) return { ...extra };
  const exe = findSccache();
  if (!exe) {
    log("sccache: not on this machine, compiling uncached");
    return { ...extra };
  }
  const port = env.SCCACHE_SERVER_PORT ?? userPort();
  return {
    ...extra,
    RUSTC_WRAPPER: exe,
    SCCACHE_CACHE_SIZE: spec.size,
    ...(port && { SCCACHE_SERVER_PORT: port }),
  };
}

/** `env` with sccache as CMake's compiler launcher on a Mac, unless the launcher is already set or the cache is off (docs/build.md of the engine). */
export function withCompilerLauncher(
  env,
  { platform = process.platform, find = sccacheEnv, log = console.log } = {},
) {
  if (platform !== "darwin") return env;
  if (env.STUDIO_COMPILER_LAUNCHER !== undefined || env.RUSTC_WRAPPER === "")
    return env;
  const port = env.SCCACHE_SERVER_PORT;
  const vars = find("dev", {
    log,
    env: { ...(port && { SCCACHE_SERVER_PORT: port }) },
  });
  const { RUSTC_WRAPPER: launcher, ...cache } = vars;
  return launcher
    ? { ...env, ...cache, STUDIO_COMPILER_LAUNCHER: launcher }
    : env;
}

/** sccache's default port, moved by the account's uid outside Windows: a server runs as the user who started it, and writes as that user. */
export function userPort(uid = windows ? undefined : process.getuid?.()) {
  if (uid === undefined) return undefined;
  return String(4226 + 100 * (uid % 100));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const vars = sccacheEnv(process.argv[2] ?? "", { log: console.error });
  const exported = process.argv.includes("--export");
  for (const [k, v] of Object.entries(vars))
    console.log(
      exported ? `export ${k}='${v.replaceAll("'", "'\\''")}'` : `${k}=${v}`,
    );
}
