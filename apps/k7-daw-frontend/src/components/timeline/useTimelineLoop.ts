// useTimelineLoop.ts — what hovers and what frames the view: the marker and task under the cursor, the
// zoom stack, Fit's flash, and the transport loop adopted from the engine only when it changes, so
// an older frame cannot undo a loop just set here.

import { useEngineState } from "@studio/engine-browser/store";
import { useEffect, useRef, useState } from "react";
import { useLatest } from "../../hooks/useLatest";
import type { WebProject } from "../../types";
import type { Viewport } from "./shared";

interface UseTimelineLoopDeps {
  proj: WebProject | null;
}

export function useTimelineLoop(d: UseTimelineLoopDeps) {
  const { proj } = d;
  // The name of the marker the cursor is over, shown in the header while hovering.
  const [hoverMarker, setHoverMarker] = useState<string | null>(null);
  // The task flag the cursor is over: its text is drawn under the ruler, which clips its own children.
  const [hoverTask, setHoverTask] = useState<{
    beat: number;
    text: string;
  } | null>(null);
  // The zoom stack: [] is the song at rest, the last entry is what's drawn.
  const [zoom, setZoom] = useState<Viewport[]>([]);
  const zoomRef = useLatest(zoom);
  // The zoom level Fit pushed, so a second Fit pops that one level and nothing a person zoomed after it.
  const fitRef = useRef<{ depth: number } | null>(null);
  // The clip Fit just framed, outlined a moment so the eye finds it.
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The transport loop as an inclusive beat range, or null. The engine enforces the wrap; this only draws the band.
  const [loop, setLoop] = useState<{ lo: number; hi: number } | null>(null);
  // …and the loop the ENGINE holds, as one string so a frame that repeats it re-renders nothing.
  const engineLoop = useEngineState((s) =>
    s.loop?.on ? `${s.loop.start}|${s.loop.end}` : s.loop ? "off" : "",
  );
  // Adopted when it CHANGES, not each frame, so a frame older than a loop just set here cannot undo it.
  const lastEngineLoop = useRef("");
  useEffect(() => {
    // Not before the document: a refreshed page hears the engine first, and would mark its loop as adopted with nowhere to draw it.
    if (!proj || engineLoop === lastEngineLoop.current) return;
    lastEngineLoop.current = engineLoop;
    if (!engineLoop) return;
    if (engineLoop === "off") {
      setLoop(null);
      return;
    }
    const [start, end] = engineLoop.split("|").map(Number);
    const lo = (start * proj.tempo) / 60;
    // The band is inclusive of its last cell; the engine's end is where the loop wraps, one cell after it.
    const hi = (end * proj.tempo) / 60 - 1;
    setLoop((cur) =>
      cur && cur.lo === lo && cur.hi === hi ? cur : { lo, hi },
    );
  }, [engineLoop, proj]);

  return {
    hoverMarker,
    setHoverMarker,
    hoverTask,
    setHoverTask,
    zoom,
    setZoom,
    zoomRef,
    fitRef,
    flash,
    setFlash,
    flashTimer,
    loop,
    setLoop,
  };
}
