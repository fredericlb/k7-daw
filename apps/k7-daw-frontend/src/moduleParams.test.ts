// An unchanged value keeps the object, so the desk is not rebuilt for it.

import { describe, expect, it } from "vitest";
import { withModuleParam } from "./moduleParams";

describe("withModuleParam", () => {
  it("answers the same object for a value already set", () => {
    const params = { lights: { dim: 0.5 } };
    expect(withModuleParam(params, "lights", "dim", 0.5)).toBe(params);
  });

  it("writes a changed value, the others kept", () => {
    const params = { lights: { dim: 0.5, hue: 1 } };
    expect(withModuleParam(params, "lights", "dim", 0.6)).toEqual({
      lights: { dim: 0.6, hue: 1 },
    });
  });
});
