// benchModule.mts — times a built module's hot paths: compile, the gestures' typed calls, a song compile, a k7x parse; sizes raw, gzip and brotli.
// A reader would get wrong what it compares: variants of one source on one machine, medians, never an absolute budget.

import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { call, provideWasmBytes, typed, wasmReady } from "../src/abi.ts";
import { parseTree } from "../src/k7x/tree.ts";

const PKG = join(import.meta.dirname, "..");
const ROOT = join(PKG, "..", "..", "..", "..");
const MODULE = resolve(process.argv[2] ?? join(PKG, "src", "k7Wasm.wasm"));
const FIXTURES = join(ROOT, "e2e", "fixtures");
const PANEL = "k7-core/modules/instruments/synth/surge-xt/ui.k7x";

function median(f: () => unknown, runs = 40): number {
  for (let i = 0; i < 8; i++) f();
  const t: number[] = [];
  for (let i = 0; i < runs; i++) {
    const a = performance.now();
    f();
    t.push(performance.now() - a);
  }
  t.sort((x, y) => x - y);
  return t[t.length >> 1] as number;
}

/** A fixture project and the fixtures' shared modules as the bundle a compile replays. */
function bundle(project: string) {
  const files: Record<string, { text: string }> = {};
  const lists: Record<string, { name: string; kind: "file" | "dir" }[]> = {};
  const walk = (disk: string, at: string) => {
    lists[at] = [];
    for (const e of readdirSync(disk, { withFileTypes: true })) {
      const path = `${at}/${e.name}`;
      lists[at].push({ name: e.name, kind: e.isDirectory() ? "dir" : "file" });
      if (e.isDirectory()) walk(join(disk, e.name), path);
      else files[path] = { text: readFileSync(join(disk, e.name), "utf8") };
    }
  };
  walk(join(FIXTURES, project), "/w/p");
  walk(join(FIXTURES, "_modules"), "/w/_modules");
  lists["/w"] = [
    { name: "p", kind: "dir" },
    { name: "_modules", kind: "dir" },
  ];
  return {
    format: 1,
    mounts: ["/w"],
    files,
    lists,
    request: {
      roots: { project: "/w/p", workspace: "/w" },
      rig: {},
      vsts: "none",
      thawed: [],
    },
  };
}

const bytes = readFileSync(MODULE);
const compileMs = median(() => new WebAssembly.Module(bytes), 10);
provideWasmBytes(bytes);
if (!(await wasmReady())) throw new Error(`${MODULE} does not load`);

const x = typed();
const gesturesMs = median(() => {
  let sum = 0;
  for (let i = 0; i < 100_000; i++) {
    sum += x.k7_g_snap_to(i * 0.013, 0.25);
    sum += x.k7_g_move_offset(i % 700, 24, 0.25, 8, i % 3);
    sum += x.k7_drag_rect(10, 10, 80, 40, i % 4, i % 33, i % 17);
    sum += x.k7_g_subdivide_beats(4, 1 + (i % 90), 40);
  }
  return sum;
}, 20);

const songs = ["mastering.k7", "video-lane.k7", "rack.k7"].map(bundle);
const songMs = median(() => {
  for (const b of songs) {
    const { handle } = call<{ handle: number }>({
      op: "song.open",
      args: { bundle: b },
    });
    call({
      op: "song.compile",
      args: { handle, want: ["engine", "web", "errors"] },
    });
    call({ op: "song.close", args: { handle } });
  }
});

const panel = readFileSync(join(ROOT, PANEL), "utf8");
const parseMs = median(() => parseTree(panel));

console.log(
  JSON.stringify({
    module: MODULE.split("/").pop(),
    raw: bytes.length,
    gzip: gzipSync(bytes, { level: 9 }).length,
    brotli: brotliCompressSync(bytes).length,
    compileMs: +compileMs.toFixed(1),
    gesturesMs: +gesturesMs.toFixed(2),
    songMs: +songMs.toFixed(2),
    parseMs: +parseMs.toFixed(2),
  }),
);
