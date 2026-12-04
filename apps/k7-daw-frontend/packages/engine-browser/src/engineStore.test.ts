// The store drops a frame that says exactly what the last one said — which is most of them, an
// idle engine sending 20 a second. What is pinned here is the OPPOSITE: the frames that must get
// through, and one family of them is invisible to every field the transport owns.
//
// A recorder node is free-running (apps/k7-daw-engine/k7-runtime/docs/recorder.md): a rig captures with the
// transport stopped, no track armed and every meter at the floor. Every equality above the
// recorders would call two such frames identical, and the take would never appear to grow.

import type { EngineState, RecorderState } from "@studio/engine-protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EngineStore, LINK_GRACE_MS } from "./engineStore";

const IDLE: EngineState = {
  playing: false,
  playhead: 0,
  levels: [],
  inputLevels: [],
  armed: [],
  recordEnabled: false,
  master: -100,
  masterClipped: false,
  consoleClipped: false,
  waveform: {},
  platters: {},
  recorders: {},
};

const rec = (over: Partial<RecorderState> = {}): RecorderState => ({
  recording: true,
  seconds: 1,
  takes: [],
  envelope: [],
  from: 0,
  ...over,
});

/** How many times the store told anybody, over these frames. */
function notifications(frames: EngineState[]): number {
  const store = new EngineStore();
  let n = 0;
  store.subscribe(() => {
    n++;
  });
  for (const f of frames) store.set(f);
  return n;
}

describe("a frame nothing else would notice", () => {
  it("gets through when a take grows", () => {
    // Nothing but `seconds` moves: no transport, no meter, no armed track.
    expect(
      notifications([
        { ...IDLE, recorders: { rec: rec({ seconds: 1 }) } },
        { ...IDLE, recorders: { rec: rec({ seconds: 2 }) } },
      ]),
    ).toBe(2);
  });

  it("gets through when the record light turns on", () => {
    expect(
      notifications([
        { ...IDLE, recorders: { rec: rec({ recording: false, seconds: 0 }) } },
        { ...IDLE, recorders: { rec: rec({ recording: true, seconds: 0 }) } },
      ]),
    ).toBe(2);
  });

  it("gets through when envelope points arrive", () => {
    // The points are what the card DRAWS, and they are sent to be appended: a frame carrying any
    // at all is new material, even with every other number unchanged.
    expect(
      notifications([
        { ...IDLE, recorders: { rec: rec({ seconds: 3 }) } },
        {
          ...IDLE,
          recorders: {
            rec: rec({ seconds: 3, envelope: [{ min: -1, max: 1 }] }),
          },
        },
      ]),
    ).toBe(2);
  });

  it("gets through when a take is finished, and when one is cleared", () => {
    const take = { file: "a.wav", seconds: 4, damaged: false };
    expect(
      notifications([
        { ...IDLE, recorders: { rec: rec({ takes: [] }) } },
        { ...IDLE, recorders: { rec: rec({ takes: [take] }) } },
        { ...IDLE, recorders: { rec: rec({ takes: [] }) } },
      ]),
    ).toBe(3);
  });
});

describe("…and one that says nothing new is still dropped", () => {
  it("holds its peace for an idle recorder", () => {
    // Drained empty twice over is the SAME frame, and this is the case that runs 20 times a
    // second for as long as a project has a recorder in it.
    const same = {
      ...IDLE,
      recorders: { rec: rec({ recording: false, seconds: 0 }) },
    };
    expect(notifications([same, { ...same }, { ...same }])).toBe(1);
  });

  it("holds its peace with no recorder at all", () => {
    // ZERO, not one: the store STARTS idle, so the first of these says nothing new either.
    expect(notifications([{ ...IDLE }, { ...IDLE }])).toBe(0);
  });

  it("still notices everything it noticed before", () => {
    // The recorder arm is an addition, not a replacement — one case from each of the others.
    // One notification apiece, the idle frame ahead of each being the store's own start.
    expect(notifications([IDLE, { ...IDLE, playing: true }])).toBe(1);
    expect(notifications([IDLE, { ...IDLE, playhead: 2 }])).toBe(1);
    expect(notifications([IDLE, { ...IDLE, armed: ["gtr"] }])).toBe(1);
    expect(notifications([IDLE, { ...IDLE, platters: { deckA: 1 } }])).toBe(1);
  });
});

// --- the take a card arrives too late for ------------------------------------------------------
//
// The bug this exists for: the engine resends a take's whole picture in ONE frame when the socket
// connects, and the card that draws it mounts a second later. Accumulating in the card meant that
// frame was always already gone — a reload drew a take that looked like it had just started. The
// STORE keeps it instead, so whoever asks, whenever, gets the whole thing.

describe("the cost report", () => {
  const load = { plugins: { p1: { cpu: 0.05 } }, process: 1e8 };

  it("is kept across the frames that carry none", () => {
    const store = new EngineStore();
    store.set({ ...IDLE, load });
    store.set({ ...IDLE, playhead: 1 });
    expect(store.getSnapshot().load).toBe(load);
  });

  it("gets through on an otherwise idle engine, and only when it is new", () => {
    expect(
      notifications([
        { ...IDLE, load },
        { ...IDLE },
        { ...IDLE, load: { ...load, process: 2e8 } },
      ]),
    ).toBe(2);
  });
});

describe("offline", () => {
  it("stops the transport where it stood when the link drops", () => {
    const store = new EngineStore();
    store.set({ ...IDLE, playing: true, playhead: 12.5, levels: [-6] });
    store.offline();
    const s = store.getSnapshot();
    expect(s.playing).toBe(false);
    expect(s.playhead).toBe(12.5);
    expect(s.levels).toEqual([]);
  });
});

describe("a recording across a dropped link", () => {
  afterEach(() => vi.useRealTimers());
  const ROLLING = { ...IDLE, playing: true, recordEnabled: true, playhead: 4 };

  it("is still rolling for a recording while the grace runs, and the link reads down", () => {
    vi.useFakeTimers();
    const store = new EngineStore();
    store.set(ROLLING);
    expect(store.linkDown()).toBe(false);
    store.offline();
    expect(store.linkDown()).toBe(true);
    expect(store.getSnapshot().playing).toBe(false);
    expect(store.held().playing).toBe(true);
    expect(store.held().recordEnabled).toBe(true);
  });

  it("follows the engine's own word once the link is back", () => {
    vi.useFakeTimers();
    const store = new EngineStore();
    store.set(ROLLING);
    store.offline();
    store.set({ ...ROLLING, playhead: 9 });
    expect(store.linkDown()).toBe(false);
    expect(store.held().playhead).toBe(9);
    store.offline();
    store.set({ ...IDLE, playhead: 9 });
    expect(store.held().playing).toBe(false);
  });

  it("ends when the grace runs out with no link, and says so", () => {
    vi.useFakeTimers();
    const store = new EngineStore();
    let told = 0;
    store.set(ROLLING);
    store.offline();
    store.subscribe(() => {
      told++;
    });
    vi.advanceTimersByTime(LINK_GRACE_MS - 1);
    expect(store.held().playing).toBe(true);
    vi.advanceTimersByTime(1);
    expect(store.held().playing).toBe(false);
    expect(told).toBe(1);
  });

  it("holds nothing for a transport that was stopped, nor past a second drop", () => {
    vi.useFakeTimers();
    const store = new EngineStore();
    store.set(IDLE);
    store.offline();
    expect(store.held().playing).toBe(false);
    store.offline();
    expect(store.held().playing).toBe(false);
  });

  it("tells the subscribers when the first frame after a drop says what offline() did", () => {
    vi.useFakeTimers();
    const store = new EngineStore();
    store.set(ROLLING);
    store.offline();
    let told = 0;
    store.subscribe(() => {
      told++;
    });
    store.set({ ...IDLE, playhead: 4 });
    expect(store.held().playing).toBe(false);
    expect(told).toBe(1);
  });
});
