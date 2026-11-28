// useTimelineViewport.ts — the view on screen: the zoom stack's rows and beats, the wheel's horizontal scale,
// the scroll kept across a pane switch and the clip window rows are culled against. Everything
// downstream reads the rows and bounds it answers.

import { timelineLayout } from "@studio/k7-wasm/gestureTimeline";
import { mobileGutter } from "@studio/ui-timeline/lanes";
import { useElementWatch } from "@studio/ui-timeline/measure";
import { useHZoom, usePanScroll } from "@studio/ui-timeline/panZoom";
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLatest } from "../../hooks/useLatest";
import { findRow, type Row, rowIndexOf } from "../../rows";
import type { WebProject } from "../../types";
import { useIsMobile } from "../../useIsMobile";
import {
  type ClipWindow,
  GUTTER_WIDE,
  MIN_ZOOM_OUT,
  PX_PER_BEAT,
  type Viewport,
  WHOLE,
} from "./shared";

interface UseTimelineViewportDeps {
  contentBeats: number;
  proj: WebProject | null;
  rows: Row[];
  setZoom: Dispatch<SetStateAction<Viewport[]>>;
  zoom: Viewport[];
}

export function useTimelineViewport(d: UseTimelineViewportDeps) {
  const { contentBeats, proj, rows, setZoom, zoom } = d;
  // --- the zoom: which rows and which beats the view is narrowed to ----------------

  const view = zoom.length ? zoom[zoom.length - 1] : null;

  // A zoom whose rows are gone describes a view that no longer exists: pop it, a level at a time.
  useEffect(() => {
    if (!rows.length) return;
    setZoom((z) => {
      let out = z;
      while (
        out.length &&
        !(
          findRow(rows, out[out.length - 1].rowFrom) &&
          findRow(rows, out[out.length - 1].rowTo)
        )
      )
        out = out.slice(0, -1);
      return out.length === z.length ? z : out; // same array unless something popped
    });
  }, [rows]);

  // The rows on screen. Zoomed runs are contiguous, so a slice suffices. Everything downstream reads this.
  const visRows: Row[] = useMemo(() => {
    if (!view) return rows;
    const a = rowIndexOf(rows, view.rowFrom);
    const b = rowIndexOf(rows, view.rowTo);
    if (a < 0 || b < 0) return rows; // mid-pop (see above) — show everything for the frame
    return rows.slice(Math.min(a, b), Math.max(a, b) + 1);
  }, [rows, view]);

  // The caret walks every drawn row, but holds a BEAT only on rows that can carry a clip (see docs/timeline.md).
  const rowsRef = useLatest(visRows);

  // Measure the pane so the beat range fills it exactly. Keyed on `proj` — before it loads there is no pane to observe.
  const scrollRef = useRef<HTMLDivElement>(null);
  // Shadows the module constants below, so layout, zoom maths and playhead offset all follow one value.
  const isMobile = useIsMobile();
  // Wheel zooms past fit and middle-drag pans; the gutter is the fixed name column and does not scale. It reads the pane's width (a phone's column grows with it, lanes.ts), which useHZoom measures.
  // Below 1 the song is drawn past its end — only at rest, since a zoomed rectangle IS its range; see docs/timeline.md.
  const [zoomX, setZoomX, zoomAtX, paneW] = useHZoom(
    scrollRef,
    {
      gutter: (w) => (isMobile ? mobileGutter(w) : GUTTER_WIDE),
      min: view ? 1 : MIN_ZOOM_OUT,
    },
    [proj],
  );
  const GUTTER = isMobile ? mobileGutter(paneW) : GUTTER_WIDE;
  // Narrowing to a rectangle leaves the zoomed-out scale behind, or the wheel would wake up below fit.
  useEffect(() => {
    if (view) setZoomX((z) => Math.max(1, z));
  }, [view, setZoomX]);
  usePanScroll(scrollRef, [proj]);

  // The beat range on screen, and the only bounds the caret and selection know: the song (or more, zoomed out), or the zoomed rectangle.
  const layout = timelineLayout(
    view,
    contentBeats,
    zoomX,
    paneW,
    GUTTER,
    PX_PER_BEAT,
    proj?.tempo ?? 0,
  );
  const { beatLo, beatHi } = layout;

  // Keep the scroll offset across a pane switch — a display:none box has no layout to hold it. See docs/timeline.md.
  const savedScroll = useRef({ left: 0, top: 0 });
  // Once loaded, not per reload: the scroller exists only after the first document, and on mount there is none to hold.
  const loaded = !!proj;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `loaded` gates the scroller's existence.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const remember = () => {
      // What has panned under the name column, which every lane-space layer clips away (UNDER_NAMES).
      el.style.setProperty("--tl-clip", `${el.scrollLeft}px`);
      if (el.clientWidth)
        savedScroll.current = { left: el.scrollLeft, top: el.scrollTop };
    };
    el.addEventListener("scroll", remember, { passive: true });
    el.style.setProperty("--tl-clip", `${el.scrollLeft}px`);
    return () => el.removeEventListener("scroll", remember);
  }, [loaded]);
  // A pane shown again lays out at 0,0: put the offset it had back.
  useElementWatch(
    scrollRef,
    (el) => {
      const { left, top } = savedScroll.current;
      if (!el.clientWidth || (!left && !top)) return;
      if (el.scrollLeft === 0 && el.scrollTop === 0) {
        el.scrollLeft = left;
        el.scrollTop = top;
      }
    },
    {},
    [loaded],
  );

  // The viewport plus a screen each way, snapped to half-screens so a scroll re-renders only when it crosses one.
  const [clipWin, setClipWin] = useState<ClipWindow>(WHOLE);
  const readClipWin = useCallback(() => {
    const el = scrollRef.current;
    // A hidden pane measures 0: keep the window it had, it is what comes back.
    if (!el?.clientWidth || !el.clientHeight) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const sx = Math.floor(el.scrollLeft / (w / 2)) * (w / 2);
    const sy = Math.floor(el.scrollTop / (h / 2)) * (h / 2);
    const next = { x0: sx - w, x1: sx + 2 * w, y0: sy - h, y1: sy + 2 * h };
    setClipWin((cur) =>
      cur.x0 === next.x0 &&
      cur.x1 === next.x1 &&
      cur.y0 === next.y0 &&
      cur.y1 === next.y1
        ? cur
        : next,
    );
  }, []);
  useElementWatch(scrollRef, readClipWin, { scroll: true }, [proj]);
  // Before paint, after useHZoom's own layout effect has moved scrollLeft: a zoom must not draw one frame of missing clips.
  // biome-ignore lint/correctness/useExhaustiveDependencies: these are the triggers, the reading is off the DOM.
  useLayoutEffect(readClipWin, [zoomX, paneW, beatLo, beatHi, readClipWin]);

  return {
    view,
    visRows,
    rowsRef,
    scrollRef,
    isMobile,
    zoomX,
    zoomAtX,
    paneW,
    GUTTER,
    layout,
    beatLo,
    beatHi,
    clipWin,
  };
}
