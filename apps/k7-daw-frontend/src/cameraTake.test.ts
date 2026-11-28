// Every abandoned or failed camera take lets the lens go, and a stopped take never passes for the next one.

import { describe, expect, it, vi } from "vitest";
import { type CameraTakeDeps, openCameraTake, takeSlot } from "./cameraTake";

function lens() {
  const stop = vi.fn();
  const close = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  return { lens: { stream, problem: null, close }, stop, close };
}

const recorded = () => ({
  recorder: {} as MediaRecorder,
  spool: { add: vi.fn(), finish: vi.fn(), discard: vi.fn() },
});

describe("takeSlot", () => {
  it("ends a take when it is abandoned, whatever starts next", () => {
    const takes = takeSlot();
    const first = takes.begin();
    takes.abandon();
    const second = takes.begin();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });
});

describe("openCameraTake", () => {
  const deps = (over: Partial<CameraTakeDeps>): CameraTakeDeps => ({
    openLens: async () => lens().lens,
    record: async () => recorded(),
    alive: () => true,
    ...over,
  });

  it("releases a lens that opened after its take was stopped and another begun", async () => {
    const takes = takeSlot();
    const first = lens();
    let open!: () => void;
    const record = vi.fn(async () => recorded());
    const opening = openCameraTake({
      openLens: () =>
        new Promise((done) => {
          open = () => done(first.lens);
        }),
      record,
      alive: takes.begin(),
    });
    takes.abandon();
    takes.begin();
    open();
    expect(await opening).toBeNull();
    expect(first.stop).toHaveBeenCalled();
    expect(first.close).toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("discards the spool and releases the lens when stopped while it opened", async () => {
    const got = lens();
    const made = recorded();
    let alive = true;
    const out = await openCameraTake(
      deps({
        openLens: async () => got.lens,
        record: async () => {
          alive = false;
          return made;
        },
        alive: () => alive,
      }),
    );
    expect(out).toBeNull();
    expect(made.spool.discard).toHaveBeenCalled();
    expect(got.stop).toHaveBeenCalled();
  });

  it("says a recorder that throws, the lens released", async () => {
    const got = lens();
    const out = await openCameraTake(
      deps({
        openLens: async () => got.lens,
        record: async () => {
          throw new Error("NotSupportedError");
        },
      }),
    );
    expect(out).toEqual({ kind: "failed", reason: "NotSupportedError" });
    expect(got.stop).toHaveBeenCalled();
  });

  it("says a lens that throws", async () => {
    const out = await openCameraTake(
      deps({
        openLens: async () => {
          throw new Error("denied");
        },
      }),
    );
    expect(out).toEqual({ kind: "failed", reason: "denied" });
  });
});
