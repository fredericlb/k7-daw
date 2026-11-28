#!/usr/bin/env node
// check-i18n-keys.mjs — `npm run lint:i18n`: refuses a message of a catalogue (`messages/en.json`) that no source names;
// `--fix` deletes it from every language (docs/lints.md).
// What a reader gets wrong: a key is used when quoted whole, or under a prefix a TypeScript template builds (`a.b.${x}`).

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Read wherever they are: the hosts whose text reaches a page as a key. */
const HOSTS = /\.(?:rs|kt|swift|cpp|h|mm|yaml|k7x)$/;
/** Read under the catalogue's own package. */
const PAGE = /\.(?:[cm]?[jt]sx?|json|html)$/;
const SKIPPED = /(?:^|\/)(?:messages|vectors|fixtures)\/|package-lock\.json$/;

/** The keys of `keys` that `sources` (`[path, text]`) never name, for the catalogue of the folder `owner`. */
export function unused(keys, owner, sources) {
  const named = new Set();
  const prefixes = new Set();
  for (const [file, text] of sources) {
    const page = PAGE.test(file) && file.startsWith(`${owner}/`);
    if (!page && !HOSTS.test(file)) continue;
    for (const m of text.matchAll(/["'`]([\w-]+(?:\.[\w-]+)+)["'`]/g))
      named.add(m[1]);
    if (page)
      for (const m of text.matchAll(/`((?:[\w-]+\.)+)\$\{/g))
        prefixes.add(m[1]);
  }
  return keys.filter(
    (k) => !named.has(k) && ![...prefixes].some((p) => k.startsWith(p)),
  );
}

function main(fix) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const files = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 << 20 },
  )
    .split("\n")
    .filter((f) => f && existsSync(join(root, f)));
  const read = (f) => readFileSync(join(root, f), "utf8");
  const sources = files
    .filter((f) => (PAGE.test(f) || HOSTS.test(f)) && !SKIPPED.test(f))
    .map((f) => [f, read(f)]);
  let found = 0;
  for (const en of files.filter((f) => f.endsWith("/messages/en.json"))) {
    const folder = dirname(en);
    const keys = Object.keys(JSON.parse(read(en))).filter(
      (k) => k !== "$schema",
    );
    const dead = new Set(unused(keys, dirname(folder), sources));
    found += dead.size;
    if (!dead.size) continue;
    if (!fix) {
      for (const k of dead) console.error(`lint:i18n: ${en}: ${k} is unused`);
      continue;
    }
    for (const f of files.filter((f) => dirname(f) === folder)) {
      const all = Object.entries(JSON.parse(read(f)));
      const kept = Object.fromEntries(all.filter(([k]) => !dead.has(k)));
      writeFileSync(join(root, f), `${JSON.stringify(kept, null, 2)}\n`);
    }
  }
  if (found && !fix) {
    console.error(
      "lint:i18n: delete them (`node scripts/check-i18n-keys.mjs --fix`) or name them whole in the source",
    );
    process.exit(1);
  }
  console.log(
    `lint:i18n: ${found ? `removed ${found} messages` : "every message is named"}`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main(process.argv.includes("--fix"));
