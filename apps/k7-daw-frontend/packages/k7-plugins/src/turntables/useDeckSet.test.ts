// The desk's knobs and gestures, as the hook answers them: read off the mapping, the engine and
// the hand, and written as one engine message each. Run on a bare hook runner, with no renderer.

import { PluginParamsStore } from "@studio/engine-browser/params";
import type { WebGraph } from "@studio/graph-model";
import type { MixView } from "@studio/k7-wasm/text";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "../test/hookHarness";
import type { Deck } from "./engine";
import { useDeckSet } from "./useDeckSet";

vi.mock("react", async (original) =>
  (await import("../test/hookHarness")).hookReact(original),
);

const written: string[] = [];
vi.mock("./mixView", () => ({
  MIX_FILE: "mix.k7x",
  MIX_VIEW_FILE: "views/mix.k7x",
  readMixView: async () => ({}),
  readMixText: async () => "",
  readPlaylistText: async () => null,
  writeMixText: async (_p: string, text: string) => {
    written.push(text);
  },
}));

const CONTROLS = ["eqLow", "filter", "trim", "level", "echo", "cue"] as const;
const MAPPING = Object.fromEntries(
  CONTROLS.map((c) => [`deckA.${c}`, { module: c, param: "P" }]),
) as unknown as MixView;

const compiled = () => ({
  name: "p",
  tempo: 120,
  sampleRate: 48000,
  timeSigNumerator: 4,
  timeSigDenominator: 4,
  masterVolume: 0,
  masterPlugins: [],
  recordDir: "",
  groups: [],
  markers: [],
  settings: { metronome: false, metronomeLevel: 0.5, countIn: 0 },
  tracks: [
    {
      id: "deckA",
      name: "deckA",
      role: "",
      contentType: "audio",
      group: "",
      generated: false,
      color: "",
      mute: false,
      solo: false,
      disabled: false,
      inputChannels: [],
      outputChannels: [],
      monitor: "off",
      inputGain: 0,
      clips: [],
      sends: [],
      automation: [],
      plugins: CONTROLS.map((c) => ({
        id: `deckA:${c}`,
        type: "x",
        name: c,
        path: "",
        presetSave: "",
        role: "",
        enabled: true,
        params: {},
      })),
    },
  ],
});

vi.mock("@studio/project-shell/project", () => ({
  projectApi: { engineDoc: async () => compiled() },
}));

const GRAPH = {
  tracks: ["deckA"],
  trackSignals: { deckA: "audio" },
  chains: {
    deckA: {
      from: "deckA",
      use: CONTROLS.map((module) => ({
        module,
        category: "audio",
        emits: "audio",
        enabled: true,
        pluginId: `deckA:${module}`,
      })),
      out: [{ to: "OUT", gain: 1 }],
    },
  },
  warnings: [],
} as unknown as WebGraph;

function desk() {
  const sent: [string, string, number][] = [];
  const engine = {
    setPluginParam: (id: string, name: string, value: number) =>
      void sent.push([id, name, value]),
    transport: vi.fn(),
    seek: vi.fn(),
  };
  const params = new PluginParamsStore();
  const deck = {
    engine,
    sendProject: vi.fn(),
    params,
    platters: { current: {} },
    setModuleParam: vi.fn(),
  } as unknown as Deck;
  const hook = renderHook(() =>
    useDeckSet(deck, "p", GRAPH, "1", MAPPING, undefined),
  );
  return { hook, sent, params, engine };
}

let mounted: { unmount(): void } | undefined;
afterEach(() => mounted?.unmount());

async function ready() {
  vi.stubGlobal("window", globalThis);
  const d = desk();
  mounted = d.hook;
  await d.hook.settle();
  return d;
}

describe("a deck's knob", () => {
  const knobs = [
    ["filter", "filterOf", "filterLive", "turnFilter", 40],
    ["trim", "trimOf", "trimLive", "turnTrim", -3],
    ["level", "levelOf", "levelLive", "turnLevel", -12],
    ["echo", "echoOf", "echoLive", "turnEcho", 0.5],
  ] as const;

  for (const [name, of, live, turn, value] of knobs) {
    it(`${name}: live once compiled, silent until turned, one message a turn`, async () => {
      const { hook, sent } = await ready();
      expect(hook.current()[live]("deckA")).toBe(true);
      expect(hook.current()[live]("deckB")).toBe(false);
      expect(hook.current()[of]("deckA")).toBeUndefined();
      hook.current()[turn]("deckA", value);
      expect(hook.current()[of]("deckA")).toBe(value);
      expect(sent.map(([id]) => id)).toEqual([`deckA:${name}`]);
    });

    it(`${name}: draws the engine's value until the hand takes it`, async () => {
      const { hook, params } = await ready();
      params.set(`deckA:${name}`, { P: 0 });
      const shown = hook.current()[of]("deckA");
      expect(typeof shown).toBe("number");
      hook.current()[turn]("deckA", value);
      expect(hook.current()[of]("deckA")).toBe(value);
    });
  }

  it("the EQ is read and turned band by band", async () => {
    const { hook, sent } = await ready();
    expect(hook.current().eqLive("deckA")).toBe(true);
    expect(hook.current().eqOf("deckA")).toEqual({});
    hook.current().turnEq("deckA", "eqLow", -6);
    expect(hook.current().eqOf("deckA")).toEqual({ eqLow: -6 });
    expect(sent.map(([id]) => id)).toEqual(["deckA:eqLow"]);
  });

  it("the cue send toggles between shut and open", async () => {
    const { hook, sent } = await ready();
    expect(hook.current().cueOn("deckA")).toBe(false);
    hook.current().toggleCue("deckA");
    expect(hook.current().cueOn("deckA")).toBe(true);
    hook.current().toggleCue("deckA");
    expect(hook.current().cueOn("deckA")).toBe(false);
    expect(sent.length).toBe(2);
  });

  it("echo-out opens the echo, shuts the channel and puts it back", async () => {
    const { hook } = await ready();
    hook.current().turnLevel("deckA", -4);
    hook.current().echoOut("deckA", true);
    expect(hook.current().echoingOut("deckA")).toBe(true);
    expect(hook.current().echoOf("deckA")).toBe(1);
    expect(hook.current().levelOf("deckA")).toBe(-60);
    hook.current().echoOut("deckA", true);
    hook.current().echoOut("deckA", false);
    expect(hook.current().echoingOut("deckA")).toBe(false);
    expect(hook.current().echoOf("deckA")).toBe(0);
    expect(hook.current().levelOf("deckA")).toBe(-4);
  });
});

describe("a deck's cues and platter", () => {
  const LOAD = { id: "song.wav", path: "song.wav", title: "Song" } as never;

  it("writes a cue into the sheet and answers it", async () => {
    const { hook } = await ready();
    hook.current().putOn("deckA", LOAD);
    hook.current().setCue("deckA", 2, 12);
    await hook.settle();
    expect(hook.current().cuesOf("deckA")).toEqual([null, null, 12]);
    expect(written.at(-1)).toContain("song.wav");
  });

  it("an empty deck neither scratches nor starts", async () => {
    const { hook, sent } = await ready();
    expect(hook.current().canScratch("deckA")).toBe(false);
    hook.current().scratch("deckA", 1);
    hook.current().toggleDeck("deckA");
    expect(hook.current().running("deckA")).toBe(false);
    expect(sent).toEqual([]);
  });

  it("a loaded deck starts, and a scratch hands its platters a rate and back", async () => {
    const { hook, sent, engine } = await ready();
    hook.current().putOn("deckA", LOAD);
    hook.current().toggleDeck("deckA");
    expect(hook.current().running("deckA")).toBe(true);
    expect(engine.transport).toHaveBeenLastCalledWith("play");
    hook.current().scratch("deckA", 2);
    hook.current().scratch("deckA", null);
    const rates = sent.filter(([, name]) => name === "Rate");
    expect(rates.length).toBeGreaterThan(1);
    expect(rates.at(-1)?.[2]).not.toBe(2);
  });
});
