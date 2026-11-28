// A slow earlier preview never lands over a newer one, or over a closed strip.

import { describe, expect, it, vi } from "vitest";
import { previewStrips } from "./previewStrip";
import type { WebProject } from "./types";

const doc = {} as WebProject;

function held() {
  let done!: () => void;
  const read = () =>
    new Promise<WebProject>((resolve) => {
      done = () => resolve(doc);
    });
  return { read, done: () => done() };
}

describe("previewStrips", () => {
  it("shows the newest request, whatever order the documents arrive in", async () => {
    const show = vi.fn();
    const strips = previewStrips(show);
    const first = held();
    const second = held();
    const a = strips.open({ kind: "clip", clip: "a" }, first.read, "");
    const b = strips.open({ kind: "clip", clip: "b" }, second.read, "");
    second.done();
    await b;
    first.done();
    await a;
    expect(show.mock.calls.map(([s]) => s.clip.id)).toEqual(["b"]);
  });

  it("stays closed when closed while reading", async () => {
    const show = vi.fn();
    const strips = previewStrips(show);
    const slow = held();
    const a = strips.open({ kind: "clip", clip: "a" }, slow.read, "");
    strips.close();
    slow.done();
    await a;
    expect(show.mock.calls).toEqual([[null]]);
  });

  it("puts a relative source under the root", async () => {
    const show = vi.fn();
    await previewStrips(show).open(
      { kind: "source", source: "a/b.wav" },
      async () => doc,
      "/work/",
    );
    expect(show.mock.calls[0]?.[0].clip).toMatchObject({
      id: "/work/a/b.wav",
      name: "b.wav",
    });
  });
});
