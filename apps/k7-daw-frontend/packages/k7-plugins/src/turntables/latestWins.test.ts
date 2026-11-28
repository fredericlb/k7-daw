// One write in flight, the newest after it, and a failure that does not stall the rest.

import { describe, expect, it, vi } from "vitest";
import { latestWins } from "./latestWins";

const settle = () => new Promise((r) => setTimeout(r, 0));

function held<T>() {
  const sent: T[] = [];
  const ends: ((fail?: Error) => void)[] = [];
  const send = (value: T) =>
    new Promise<void>((ok, no) => {
      sent.push(value);
      ends.push((fail) => (fail ? no(fail) : ok()));
    });
  return { sent, ends, send };
}

describe("latestWins", () => {
  it("holds the newer ones back and sends only the last", async () => {
    const { sent, ends, send } = held<number>();
    const push = latestWins(send);
    push(1);
    push(2);
    push(3);
    await settle();
    expect(sent).toEqual([1]);
    ends[0]?.();
    await settle();
    expect(sent).toEqual([1, 3]);
  });

  it("says a failure and goes on", async () => {
    const { sent, ends, send } = held<number>();
    const failed = vi.fn();
    const push = latestWins(send, failed);
    push(1);
    await settle();
    push(2);
    ends[0]?.(new Error("down"));
    await settle();
    expect(failed).toHaveBeenCalledWith(new Error("down"), 1);
    expect(sent).toEqual([1, 2]);
  });

  it("keeps the newest write of every key", async () => {
    const { sent, ends, send } = held<[string, number]>();
    const push = latestWins(send, undefined, ([key]) => key);
    push(["a", 1]);
    push(["a", 2]);
    push(["b", 3]);
    for (let i = 0; i < 3; i++) {
      await settle();
      ends[i]?.();
    }
    await settle();
    expect(sent).toEqual([
      ["a", 1],
      ["a", 2],
      ["b", 3],
    ]);
  });
});
