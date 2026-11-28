// handedBytes.test.ts — the render page's path: bytes handed over are compiled asynchronously, as Chromium
// requires past 8 MB on the main thread (apps/k7-daw-backend/docs/service.md, "Picture render").
import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";

const real = globalThis.WebAssembly;

afterEach(() => {
  globalThis.WebAssembly = real;
  vi.resetModules();
});

test("bytes handed over load where a synchronous compile past 8 MB is refused", async () => {
  const bytes = readFileSync(new URL("./k7Wasm.wasm", import.meta.url));
  expect(bytes.byteLength).toBeGreaterThan(8 << 20);
  // A runtime with Chromium's main-thread rule: `new Module` refuses big buffers, the async compile takes them.
  class Refusing extends real.Module {
    constructor(b: BufferSource) {
      if ((b as Uint8Array).byteLength > 8 << 20)
        throw new RangeError(
          "WebAssembly.Compile is disallowed on the main thread",
        );
      super(b);
    }
  }
  globalThis.WebAssembly = { ...real, Module: Refusing } as typeof WebAssembly;
  vi.resetModules();
  const boot = await import("./boot.ts");
  boot.provideWasmBytes(new Uint8Array(bytes));
  expect(await boot.wasmReady()).toBe(true);
});
