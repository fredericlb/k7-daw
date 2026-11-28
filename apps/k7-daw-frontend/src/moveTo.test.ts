import { describe, expect, it, vi } from "vitest";
import { moveToAction, parentOf } from "./moveTo";

const run = (path: string, to: string) => {
  const move = vi.fn();
  const action = moveToAction({ root: ".", when: () => true, move });
  action.run({ node: null, path, name: path, dir: true, root: false }, to);
  return move.mock.calls;
};

describe("Move to…", () => {
  it("starts from the folder the entry is in", () => {
    expect(parentOf("a/b/c.k7x", ".")).toBe("a/b");
    expect(parentOf("c.k7x", ".")).toBe(".");
  });

  it("moves to the folder typed, trailing slash dropped", () => {
    expect(run("a/b.k7x", "c/d/")).toEqual([["a/b.k7x", "c/d"]]);
  });

  it("writes nothing for the same folder or a folder inside the entry", () => {
    expect(run("a/b.k7x", "a")).toEqual([]);
    expect(run("a", "a/inside")).toEqual([]);
  });
});
