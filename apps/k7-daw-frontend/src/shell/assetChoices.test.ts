// A picker's click answers either the module's files or a said failure, never nothing.

import { describe, expect, it, vi } from "vitest";
import { readAssetChoices } from "./assetChoices";

describe("readAssetChoices", () => {
  it("says a graph that could not be read", async () => {
    const open = vi.fn();
    const failed = vi.fn();
    const error = new Error("down");
    await readAssetChoices(() => Promise.reject(error), "amp", open, failed);
    expect(open).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(error);
  });

  it("opens on the module's own choices", async () => {
    const open = vi.fn();
    await readAssetChoices(
      async () =>
        ({
          chains: { a: { use: [{ module: "amp", assetChoices: ["x.nam"] }] } },
        }) as never,
      "amp",
      open,
      vi.fn(),
    );
    expect(open).toHaveBeenCalledWith(["x.nam"]);
  });
});
