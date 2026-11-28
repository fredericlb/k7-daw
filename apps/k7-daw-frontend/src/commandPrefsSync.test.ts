// A Save before the stored document is read writes nothing; a refused write is said and can be retried.

import { afterEach, describe, expect, it, vi } from "vitest";
import { commandPrefsSync } from "./commandPrefsSync";
import { retrying } from "./retrying";

function io() {
  return {
    read: vi.fn(async () => ({ "ui play": { key: "p" } })),
    write: vi.fn(async (_: unknown) => undefined),
    apply: vi.fn(),
    unread: vi.fn(),
    failed: vi.fn(),
  };
}

describe("commandPrefsSync", () => {
  it("refuses a Save while the stored document is unread", async () => {
    const i = io();
    i.read.mockRejectedValueOnce(new Error("down"));
    const sync = commandPrefsSync(i);
    await expect(sync.load()).rejects.toThrow("down");
    await sync.save({});
    expect(i.write).not.toHaveBeenCalled();
    expect(i.apply).not.toHaveBeenCalled();
    expect(i.unread).toHaveBeenCalledTimes(1);
    await sync.load();
    await sync.save({});
    expect(i.write).toHaveBeenCalledTimes(1);
  });

  it("says a write that did not land, and retries with the newest document", async () => {
    const i = io();
    i.write.mockRejectedValueOnce(new Error("full"));
    const sync = commandPrefsSync(i);
    await sync.load();
    await sync.save({ a: { key: "a" } });
    expect(i.failed).toHaveBeenCalledTimes(1);
    const retry = i.failed.mock.calls[0]?.[1] as () => Promise<unknown>;
    await sync.save({ b: { key: "b" } });
    await retry();
    expect(i.write).toHaveBeenLastCalledWith({ b: { key: "b" } });
  });
});

describe("retrying", () => {
  afterEach(() => vi.useRealTimers());

  it("asks again until it answers, and not after", async () => {
    vi.useFakeTimers();
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error("1"))
      .mockRejectedValueOnce(new Error("2"))
      .mockResolvedValue(1);
    const failed = vi.fn();
    retrying(read, failed);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(3);
    expect(failed).toHaveBeenCalledTimes(2);
  });

  it("stops when told to", async () => {
    vi.useFakeTimers();
    const read = vi.fn().mockRejectedValue(new Error("down"));
    const stop = retrying(read);
    await vi.advanceTimersByTimeAsync(600);
    stop();
    const asked = read.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(asked);
  });
});
