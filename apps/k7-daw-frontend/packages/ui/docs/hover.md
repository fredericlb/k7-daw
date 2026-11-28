# Hover: a mouse, or a Pencil held over an iPad

What lights up under a pointer that hovers, and why an iPad's Apple Pencil gets it while a finger does not.
The code is [hover.ts](../src/lib/hover.ts) and the `hover` variant in [theme.css](../src/theme.css).

## Choices

- **Hover follows the pointer in hand, not the device.** On iPad, the Pencil hovers about a centimetre
  above the screen (the M2 iPads and later), and WebKit sends that to the page as pointer events with
  `pointerType === "pen"` and no button down, and applies `:hover`. The media queries still answer
  `hover: none`, because the finger is the device's main pointer. So a media query cannot decide whether
  hover styling may show. The last pointer seen decides it.
- **The `hover:` variant holds in two cases:** under `(hover: hover)`, as Tailwind's own variant does,
  or while `<html>` carries `data-hover`. `trackHoverPointer` sets that attribute when a mouse or a pen
  comes over or presses, and removes it when a finger does. A finger's tap leaves `:hover` stuck on what
  it touched, and `data-hover` is gone by then, so nothing lights up.
- **The attribute adds no specificity** (`:where(...)`): a `hover:` utility ranks against the other
  variants exactly as Tailwind's own variant does, so a desk with a mouse draws what it drew before.
- **`canHover` is the test a component uses** where it branches on the pointer (the minimap's peek): a
  mouse or a pen. A branch about pressing, such as a hold before a drag, still asks whether the pointer is
  `touch`. A pen presses the way a mouse does, at once.
- **The height of the tip is not used.** The page never sees it: only UIKit's hover recognizer reports it,
  and reaching it would take a native bridge for a gain nothing here needs.
