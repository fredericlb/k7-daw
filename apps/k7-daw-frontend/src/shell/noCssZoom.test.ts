// noCssZoom.test.ts — no style in the page uses CSS `zoom`: before Chromium 128 a zoomed box is measured
// away from where it is drawn, so taps and popovers miss on an older Android WebView (docs/shell.md).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const src = join(import.meta.dirname, "..");

it("no component styles itself with CSS zoom", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter(
    (f) => f.endsWith(".tsx"),
  );
  expect(files.length).toBeGreaterThan(50);
  const zoomed = files.filter((f) =>
    /style=\{\{[^}]*\bzoom:/.test(readFileSync(join(src, f), "utf8")),
  );
  expect(zoomed).toEqual([]);
});
