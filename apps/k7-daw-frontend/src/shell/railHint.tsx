// railHint.tsx — the names of the rail's icon buttons, shown beside the rail: on a pointer's hover, on keyboard focus,
// and on a finger held still (the app's long press sends `contextmenu`, and swallows the click that follows).

import {
  type FocusEvent,
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

/** How long a name asked for by a finger stays up. */
const HELD_MS = 2000;

export interface Hint {
  text: string;
  /** The button's vertical middle, and the distance from the window's right edge to its left one. */
  top: number;
  right: number;
}

/** The name of the button `target` is in: its `data-hint`, else its accessible name. */
export function hintOf(target: Element): Hint | null {
  const el = target.closest<HTMLElement>("button, a");
  const text = el?.dataset.hint ?? el?.getAttribute("aria-label");
  if (!el || !text) return null;
  const r = el.getBoundingClientRect();
  return {
    text,
    top: r.top + r.height / 2,
    right: window.innerWidth - r.left + 8,
  };
}

/** The handlers of the rail, and the bubble to draw beside it. */
export function useRailHint() {
  const [hint, setHint] = useState<Hint | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setHint(null);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = (target: EventTarget) => {
    clearTimeout(timer.current);
    setHint(hintOf(target as Element));
  };
  const handlers = {
    // A touch also "hovers" on its way to a tap, which must not flash a name over the panel it opens.
    onPointerOver: (e: PointerEvent) => {
      if (e.pointerType !== "touch") show(e.target);
    },
    onPointerLeave: (e: PointerEvent) => {
      if (e.pointerType !== "touch") hide();
    },
    onFocus: (e: FocusEvent) => {
      if (e.target.matches(":focus-visible")) show(e.target);
    },
    onBlur: hide,
    onScroll: hide,
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      show(e.target);
      timer.current = setTimeout(hide, HELD_MS);
    },
  };
  const bubble = hint ? (
    // The button already carries the name for a screen reader; this is for the eye.
    <span
      aria-hidden
      data-testid="rail-hint"
      className="float type-label pointer-events-none fixed z-(--k7-z-menu) -translate-y-1/2 whitespace-nowrap rounded-full px-3 py-1.5 text-fg-1"
      style={{ top: hint.top, right: hint.right }}
    >
      {hint.text}
    </span>
  ) : null;
  return { handlers, bubble };
}
