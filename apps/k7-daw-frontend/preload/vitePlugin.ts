// vitePlugin.ts — in the built index.html, `<link rel="modulepreload">` for `appMain` and its static imports,
// and a fetch preload for the WebAssembly module. main.tsx reaches appMain by a dynamic import, and the module
// is fetched only once appMain runs, so without these both arrive hops late (../docs/shell.md).

import type { HtmlTagDescriptor, Plugin } from "vite";

/** The part of a Rollup output file this reads, so the walk is tested without a build. */
export interface PreloadChunk {
  type: "chunk" | "asset";
  fileName: string;
  isEntry?: boolean;
  facadeModuleId?: string | null;
  imports?: string[];
}

/** `entry`'s chunk and its static imports, minus what the HTML's own entry already preloads. */
export function preloadFiles(
  bundle: Record<string, PreloadChunk>,
  entry: string,
): string[] {
  const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const closure = (start: PreloadChunk): Set<string> => {
    const seen = new Set<string>();
    const walk = (c: PreloadChunk) => {
      if (seen.has(c.fileName)) return;
      seen.add(c.fileName);
      for (const i of c.imports ?? []) {
        const next = byName.get(i);
        if (next) walk(next);
      }
    };
    walk(start);
    return seen;
  };
  const target = chunks.find((c) =>
    c.facadeModuleId?.replaceAll("\\", "/").endsWith(entry),
  );
  if (!target) return [];
  const already = new Set<string>();
  for (const c of chunks)
    if (c.isEntry) for (const f of closure(c)) already.add(f);
  return [...closure(target)].filter((f) => !already.has(f));
}

/** The emitted asset of the module named `name`: its hashed `.wasm` file. */
export function wasmFile(
  bundle: Record<string, PreloadChunk>,
  name: string,
): string | undefined {
  const hashed = new RegExp(`(^|/)${name}-[^/]+\\.wasm$`);
  return Object.keys(bundle).find((f) => hashed.test(f));
}

export function entryPreloadPlugin(
  entry = "/src/appMain.tsx",
  wasm = "k7Wasm",
): Plugin {
  let base = "/";
  return {
    name: "k7-entry-preload",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx): HtmlTagDescriptor[] {
        if (!ctx.bundle) return [];
        const bundle = ctx.bundle as unknown as Record<string, PreloadChunk>;
        const tags: HtmlTagDescriptor[] = preloadFiles(bundle, entry).map(
          (f) => ({
            tag: "link",
            attrs: { rel: "modulepreload", crossorigin: true, href: base + f },
            injectTo: "head",
          }),
        );
        const module = wasmFile(bundle, wasm);
        // `crossorigin` gives the preload the mode of the page's own `fetch`, or the file is downloaded twice.
        if (module)
          tags.push({
            tag: "link",
            attrs: {
              rel: "preload",
              as: "fetch",
              type: "application/wasm",
              crossorigin: true,
              href: base + module,
            },
            injectTo: "head",
          });
        return tags;
      },
    },
  };
}
