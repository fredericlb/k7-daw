import { describe, expect, it } from "vitest";
import { togglePicked } from "./lanePick";

describe("picking lanes", () => {
  it("brings the caret's lane in with the first Shift+click", () => {
    expect(togglePicked([], "b", "a")).toEqual(["a", "b"]);
  });

  it("picks only what is tapped in select mode, one lane at a time", () => {
    const one = togglePicked([], "b", null);
    expect(one).toEqual(["b"]);
    expect(togglePicked(one, "c", null)).toEqual(["b", "c"]);
    expect(togglePicked(["b", "c"], "b", null)).toEqual(["c"]);
  });
});
