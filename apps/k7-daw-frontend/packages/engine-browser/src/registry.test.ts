// registry.test.ts — `select` turns the registry's two "no" answers into a `ClaimLost`, never a
// network error: 409 (the claim moved on) and 403 `unowned` (an engine off this device).

import { afterEach, describe, expect, it, vi } from "vitest";
import { ClaimLost, registryClient } from "./registry";

const json = async <T>(res: Response, what: string): Promise<T> => {
  if (!res.ok) throw new Error(`${what} ${res.status}`);
  return (await res.json()) as T;
};

const answer = (status: number, body: object) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );

afterEach(() => vi.unstubAllGlobals());

describe("registryClient.select", () => {
  it("throws a `refused` ClaimLost for an engine off this device", async () => {
    answer(403, { error: "unowned" });
    const e = await registryClient("", json)
      .select("e1", "tok", 3, null)
      .catch((x) => x);
    expect(e).toBeInstanceOf(ClaimLost);
    expect((e as ClaimLost).reason).toBe("refused");
  });

  it("leaves any other 403 a plain error", async () => {
    answer(403, { error: "bad token" });
    const e = await registryClient("", json)
      .select("e1", "tok", 3, null)
      .catch((x) => x);
    expect(e).not.toBeInstanceOf(ClaimLost);
  });
});

describe("registryClient.patchPrefs", () => {
  it("writes nothing when the document cannot be read", async () => {
    const fetched = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetched);
    await expect(
      registryClient("", json).patchPrefs({ engineId: "e" }),
    ).rejects.toThrow("preferences 500");
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("merges the field into what is stored", async () => {
    const sent: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") sent.push(String(init.body));
        return new Response(JSON.stringify({ commands: {}, engineId: "a" }));
      }),
    );
    await registryClient("", json).patchPrefs({ engineId: "b" });
    expect(sent).toEqual([JSON.stringify({ commands: {}, engineId: "b" })]);
  });
});
