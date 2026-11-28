// The shell's snapshot is the problem count, which a line that is no problem leaves unchanged.

import { describe, expect, it, vi } from "vitest";
import { logStore } from "./logStore";

describe("logStore", () => {
  it("leaves the shell's snapshot alone on a line that is no problem", () => {
    const store = logStore();
    const heard = vi.fn();
    store.subscribe(heard);
    store.push("error", "boom");
    const before = store.problems();
    store.push("info", "fine");
    expect(heard).toHaveBeenCalledTimes(2);
    expect(store.problems()).toBe(before);
    expect(store.lines()).toHaveLength(2);
  });

  it("keeps the newest 500 and counts the problems among them", () => {
    const store = logStore();
    store.push("error", "old");
    for (let i = 0; i < 500; i++) store.push("info", `${i}`);
    expect(store.lines()).toHaveLength(500);
    expect(store.problems()).toBe(0);
    store.clear();
    expect(store.lines()).toEqual([]);
  });
});
