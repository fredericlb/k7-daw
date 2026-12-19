import type { CloneJob } from "@studio/k7-wasm/types";
import { describe, expect, it } from "vitest";
import { cloneRow } from "./cloneJobs";

const job = (over: Partial<CloneJob>): CloneJob => ({
  name: "band",
  state: "running",
  phase: "files",
  done: 2_000_000,
  total: 8_000_000,
  attempt: 1,
  error: null,
  ...over,
});

describe("cloneRow", () => {
  it("draws a running clone's bar from its phase's own count", () => {
    const r = cloneRow(job({}));
    expect(r).toMatchObject({
      key: "clone:band",
      kind: "workspace",
      phase: "running",
      received: 2_000_000,
      total: 8_000_000,
    });
    expect(r.detail).toContain("2");
  });

  it("leaves the total unknown while the phase has none", () => {
    expect(cloneRow(job({ phase: "connect", done: 0, total: 0 })).total).toBe(
      undefined,
    );
  });

  it("keeps a clone waiting to retry running, and an ended one says no step", () => {
    expect(cloneRow(job({ state: "waiting" })).phase).toBe("running");
    const failed = cloneRow(job({ state: "failed", error: "offline" }));
    expect(failed).toMatchObject({ phase: "failed", error: "offline" });
    expect(failed.detail).toBe(undefined);
  });
});
