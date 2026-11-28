// stripEngine.mjs — on a Mac, keeps the engine's debug symbols in a .dSYM and strips the local symbols from the staged copy.
// A reader would get wrong the order: the .dSYM is made from the build's own binary, while its object files are still there,
// and the strip comes before any signing, which it would undo (docs/buildEngine.md).

import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { basename, join } from "node:path";

/** `built` is the build's binary and `staged` its copy; the symbols land in `symbols/<name>.dSYM`. */
export function stripEngine({ built, staged, symbols, run = execFileSync }) {
  const dsym = join(symbols, `${basename(staged)}.dSYM`);
  rmSync(dsym, { recursive: true, force: true });
  mkdirSync(symbols, { recursive: true });
  run("dsymutil", [built, "-o", dsym], { stdio: "inherit" });
  // `-x` removes local symbols and the debug map, and keeps every global one.
  run("strip", ["-x", staged], { stdio: "inherit" });
  return dsym;
}
