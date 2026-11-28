// sccache.test.mjs — when the engine's build takes sccache as CMake's compiler launcher: `node --test` this file.

import assert from "node:assert/strict";
import { test } from "node:test";
import { withCompilerLauncher } from "./sccache.mjs";

const found = () => ({
  RUSTC_WRAPPER: "/bin/sccache",
  SCCACHE_CACHE_SIZE: "10G",
});
const launch = (env, opts = {}) =>
  withCompilerLauncher(env, { platform: "darwin", find: found, ...opts });

test("a Mac with sccache gets the launcher and the cache's settings", () => {
  assert.deepEqual(launch({ A: "1" }), {
    A: "1",
    SCCACHE_CACHE_SIZE: "10G",
    STUDIO_COMPILER_LAUNCHER: "/bin/sccache",
  });
});

test("a launcher already set wins, even an empty one", () => {
  const env = { STUDIO_COMPILER_LAUNCHER: "" };
  assert.equal(launch(env), env);
});

test("nothing where the cache is off, off the Mac, or with no sccache", () => {
  const off = { RUSTC_WRAPPER: "" };
  assert.equal(launch(off), off);
  const env = {};
  assert.equal(launch(env, { platform: "linux" }), env);
  assert.equal(launch(env, { find: () => ({}) }), env);
});
