// The pointer that decides hover styling: a mouse or a pen sets `data-hover`, a finger clears it (docs/hover.md).

import { afterEach, describe, expect, it } from "vitest";
import { canHover, trackHoverPointer } from "./hover";

const g = globalThis as { window?: EventTarget };
const hadWindow = "window" in g;

/** A root that records its one attribute, as <html> would. */
function fakeRoot() {
  const attrs = new Set<string>();
  return {
    attrs,
    root: {
      setAttribute: (n: string) => attrs.add(n),
      removeAttribute: (n: string) => attrs.delete(n),
    } as unknown as HTMLElement,
  };
}

const send = (type: string, pointerType: string) =>
  g.window?.dispatchEvent(Object.assign(new Event(type), { pointerType }));

afterEach(() => {
  if (!hadWindow) delete g.window;
});

describe("hover follows the pointer in hand", () => {
  it("a mouse and a pen can hover, a finger cannot", () => {
    expect(canHover("mouse")).toBe(true);
    expect(canHover("pen")).toBe(true);
    expect(canHover("touch")).toBe(false);
  });

  it("a Pencil over the glass sets it, a finger's tap clears it, and stopping detaches", () => {
    if (!hadWindow) g.window = new EventTarget();
    const { attrs, root } = fakeRoot();
    const stop = trackHoverPointer(root);
    send("pointerover", "pen");
    expect(attrs.has("data-hover")).toBe(true);
    send("pointerdown", "touch");
    expect(attrs.has("data-hover")).toBe(false);
    send("pointerover", "mouse");
    expect(attrs.has("data-hover")).toBe(true);
    stop();
    send("pointerdown", "touch");
    expect(attrs.has("data-hover")).toBe(true);
  });
});
