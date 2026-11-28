import { describe, expect, it } from "vitest";
import { scrollToShow } from "./tabs";

describe("a tab row wider than the screen", () => {
  it("scrolls just enough to show the chosen tab", () => {
    // 340 wide, the last tab from 330 to 400: cut off until the row moves 60.
    expect(scrollToShow(0, 340, 330, 70)).toBe(60);
    expect(scrollToShow(60, 340, 0, 70)).toBe(0);
    expect(scrollToShow(20, 340, 100, 70)).toBe(20);
  });
});
