// vitePlugin.test.ts — what the built page preloads: appMain's static closure, not the entry's, and the module.

import { describe, expect, it } from "vitest";
import { type PreloadChunk, preloadFiles, wasmFile } from "./vitePlugin.ts";

const chunk = (
  fileName: string,
  imports: string[] = [],
  extra: Partial<PreloadChunk> = {},
): PreloadChunk => ({ type: "chunk", fileName, imports, ...extra });

describe("preloadFiles", () => {
  const bundle: Record<string, PreloadChunk> = {
    "main.js": chunk("main.js", ["shared.js"], { isEntry: true }),
    "shared.js": chunk("shared.js"),
    "appMain.js": chunk("appMain.js", ["shared.js", "react.js"], {
      facadeModuleId: "C:\\k7\\apps\\k7\\frontend\\src\\appMain.tsx",
    }),
    "react.js": chunk("react.js", ["scheduler.js"]),
    "scheduler.js": chunk("scheduler.js"),
    "App.js": chunk("App.js", ["react.js"]),
    "style.css": { type: "asset", fileName: "style.css" },
  };

  it("preloads appMain and what it imports, past what the entry already has", () => {
    expect(preloadFiles(bundle, "/src/appMain.tsx").sort()).toEqual([
      "appMain.js",
      "react.js",
      "scheduler.js",
    ]);
  });

  it("preloads nothing when the entry is not in the bundle", () => {
    expect(preloadFiles(bundle, "/src/missing.tsx")).toEqual([]);
  });
});

describe("wasmFile", () => {
  const asset = (fileName: string): PreloadChunk => ({
    type: "asset",
    fileName,
  });
  const bundle = Object.fromEntries(
    [
      "assets/other-a1.wasm",
      "assets/k7Wasm-B2_c.wasm",
      "assets/k7Wasm-B2_c.wasm.br",
    ].map((f) => [f, asset(f)]),
  );

  it("is the named module's hashed file, not a compressed twin", () => {
    expect(wasmFile(bundle, "k7Wasm")).toBe("assets/k7Wasm-B2_c.wasm");
  });

  it("is nothing for a module the build did not emit", () => {
    expect(wasmFile(bundle, "missing")).toBeUndefined();
  });
});
