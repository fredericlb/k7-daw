// useDeskRoom.ts — the room the desk is given, kept current: an element's content size, and whether a finger
// may be on it. The desk draws itself against both (deskLayout.ts, deskRoom.ts): the same surface is a
// pane, a tablet held upright, or a phone, and none of that is knowable from props.

import { type RefObject, useEffect, useState } from "react";
import { DESK_QUERY } from "./deskRoom";

/** An element's CONTENT-box size in CSS pixels — 0 for one frame, which the layout answers. */
export function useContentSize(
  ref: RefObject<HTMLElement | null>,
  /** Changes when another element takes the ref, so it is the one watched. */
  which?: unknown,
): {
  width: number;
  height: number;
} {
  const [size, setSize] = useState({ width: 0, height: 0 });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `which` says the ref moved to another element.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      // A hidden pane measures nothing: the last size stays, so coming back draws no wrong frame.
      const box = entry?.contentRect;
      if (box && (box.width > 0 || box.height > 0))
        setSize({ width: box.width, height: box.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, which]);
  return size;
}

/** Anywhere but a mouse on a large window: the controls are 44 px (the `desk:` variant, negated). */
export function useComfy(): boolean {
  const query = () =>
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia(DESK_QUERY)
      : null;
  const [comfy, setComfy] = useState(() => query()?.matches === false);
  useEffect(() => {
    const mq = query();
    if (!mq) return;
    const onChange = () => setComfy(!mq.matches);
    mq.addEventListener("change", onChange);
    onChange();
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return comfy;
}
