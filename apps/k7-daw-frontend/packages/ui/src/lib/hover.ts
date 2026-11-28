// hover.ts — which kind of pointer the page saw last, so hover styling follows a mouse or an Apple Pencil
// held over the glass, and never a finger.
// The one thing a reader gets wrong: an iPad answers `hover: none` even when its Pencil hovers (docs/hover.md).

/** Can this pointer hover without pressing? A mouse can, a Pencil held over the screen can, a finger cannot. */
export function canHover(pointerType: string): boolean {
  return pointerType === "mouse" || pointerType === "pen";
}

/** Keep `data-hover` on the root while the last pointer seen can hover — theme.css's `hover:` reads it; the return stops. */
export function trackHoverPointer(
  root: HTMLElement = document.documentElement,
): () => void {
  const seen = (e: PointerEvent) => {
    if (canHover(e.pointerType)) root.setAttribute("data-hover", "");
    else root.removeAttribute("data-hover");
  };
  const opts = { capture: true, passive: true } as const;
  window.addEventListener("pointerover", seen, opts);
  window.addEventListener("pointerdown", seen, opts);
  return () => {
    window.removeEventListener("pointerover", seen, opts);
    window.removeEventListener("pointerdown", seen, opts);
  };
}
