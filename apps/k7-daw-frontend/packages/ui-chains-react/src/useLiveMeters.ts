// useLiveMeters.ts — what keeps the live cables moving: the ripple's and the swing's clocks, each
// mounted once and steered through refs, and the meters read straight off the store with the
// picture on the same frame (docs/liveCables.md).

import type { EngineStore } from "@studio/engine-browser/store";
import {
  type LaneSource,
  type NodeFlow,
  seedFlows,
  seedsEq,
} from "@studio/k7-wasm/chains";
import { WOBBLE_FPS, WOBBLE_HZ } from "@studio/ui-chains/cableCanvas";
import type { LaneSpan } from "@studio/ui-chains/cables";
import { liveVideoLanes } from "@studio/ui-chains/cables";
import { type CableSway, stepSway } from "@studio/ui-chains/hang";
import type { LaneNotes } from "@studio/ui-chains/noteLoad";
import { noteLoadAt } from "@studio/ui-chains/noteLoad";
import { type RefObject, useEffect } from "react";
import { EMPTY_ORDER, NOOP } from "./chainsStores";

interface UseLiveMetersDeps {
  applyMeter: RefObject<(seeds: Map<string, NodeFlow>) => void>;
  hostStore: EngineStore | null;
  liveRef: RefObject<Map<string, number>>;
  noteLanes: Readonly<Record<string, LaneNotes>> | undefined;
  paintRef: RefObject<() => void>;
  phase: RefObject<number>;
  rippleRef: RefObject<() => void>;
  seedRef: RefObject<Map<string, NodeFlow>>;
  swayKick: RefObject<() => void>;
  sways: RefObject<Map<string, CableSway>>;
  trackOrder: string[] | undefined;
  videoSpans: Readonly<Record<string, readonly LaneSpan[]>> | undefined;
}

export function useLiveMeters(d: UseLiveMetersDeps) {
  const {
    applyMeter,
    hostStore,
    liveRef,
    noteLanes,
    paintRef,
    phase,
    rippleRef,
    seedRef,
    swayKick,
    sways,
    trackOrder,
    videoSpans,
  } = d;
  // The ripple, on its own clock at WOBBLE_HZ, mounted ONCE and steered by `liveRef`.
  useEffect(() => {
    let raf = 0;
    let lastAt = 0;
    const step = 1000 / WOBBLE_FPS;
    const tick = (now: number) => {
      if (liveRef.current.size === 0) {
        raf = 0; // nothing carries signal any more: stop, and let `sync` restart us
        return;
      }
      raf = requestAnimationFrame(tick);
      if (now - lastAt < step) return;
      // By REAL elapsed time, not by a fixed increment, so capping the rate slows nothing down.
      phase.current += Math.PI * 2 * WOBBLE_HZ * ((now - lastAt) / 1000);
      lastAt = now;
      paintRef.current();
    };
    const sync = () => {
      if (raf || liveRef.current.size === 0) return;
      lastAt = performance.now();
      raf = requestAnimationFrame(tick);
    };
    rippleRef.current = sync;
    sync();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      rippleRef.current = NOOP;
    };
  }, []);

  // The SWING's clock, beside the ripple's: kicked by every rebuild, and a kick while running is a no-op.
  useEffect(() => {
    let raf = 0;
    let lastAt = 0;
    const tick = (now: number) => {
      // Capped dt: a background tab's first frame back would otherwise integrate seconds at once.
      const dt = Math.min(0.05, (now - lastAt) / 1000);
      lastAt = now;
      let moving = false;
      for (const s of sways.current.values())
        if (stepSway(s, dt)) moving = true;
      paintRef.current();
      raf = moving ? requestAnimationFrame(tick) : 0;
    };
    swayKick.current = () => {
      if (raf) return;
      lastAt = performance.now();
      raf = requestAnimationFrame(tick);
    };
    return () => {
      if (raf) cancelAnimationFrame(raf);
      swayKick.current = NOOP;
    };
  }, []);

  // The meters straight off the store, and the PICTURE on the same frame — docs/liveCables.md.
  useEffect(() => {
    if (!hostStore) return;
    const order = trackOrder ?? EMPTY_ORDER;
    const spans = videoSpans;
    const read = (): void => {
      const s = hostStore.getSnapshot();
      const showing =
        spans && s.playing ? liveVideoLanes(spans, s.playhead) : EMPTY_ORDER;
      const lanes: Record<string, LaneSource> = {};
      for (let i = 0; i < order.length; i++) {
        const id = order[i];
        const notes = noteLanes?.[id];
        lanes[id] = {
          db: s.levels[i],
          ...(notes
            ? {
                notes: {
                  load: noteLoadAt(notes.spans, s.playhead),
                  peak: notes.peak,
                },
              }
            : {}),
        };
      }
      for (const id of showing) lanes[id] = { ...lanes[id], showing: true };
      const seeds = seedFlows(lanes);
      if (seedsEq(seeds, seedRef.current)) return;
      seedRef.current = seeds;
      applyMeter.current(seeds);
    };
    read();
    return hostStore.subscribe(read);
  }, [hostStore, trackOrder, videoSpans, noteLanes]);
}
