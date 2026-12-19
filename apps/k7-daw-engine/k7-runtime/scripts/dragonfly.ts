// dragonfly.ts — what `DragonflyPlugin` claims about a SOUND, rendered and measured.
//
// A short note into each of the four models: the reverb rings after the note stops, the ring dies
// away, and Hall's "Late Level" at 0 takes its tail with it. No TypeScript test can see a live
// te::Edit, and the C++ suites build none (see AGENTS.md); docs/dragonflyPlugin.md says what is claimed.
//   npx tsx apps/k7-daw-engine/k7-runtime/scripts/dragonfly.ts

import { renderProject } from "./lib/take-render/renderProject.ts";
import { readWav } from "./wav.ts";

type Knobs = Record<string, number>;

// A quarter-beat note at the top of an eight-beat clip: four seconds, nearly all of them tail.
function doc(reverb: { type: string; params: Knobs } | null) {
  const plugins: unknown[] = [
    { id: "t:synth", type: "4osc", name: "synth", role: "instrument" },
    { id: "t:mix", type: "studio_mixer", name: "mix", role: "audioFX", params: { Volume: -12 } },
  ];
  if (reverb)
    plugins.push({
      id: "t:verb",
      type: reverb.type,
      name: "verb",
      role: "audioFX",
      params: { "@mix": 0.5, ...reverb.params },
    });
  return {
    name: "dragonfly",
    tempo: 120,
    sampleRate: 48000,
    timeSigNumerator: 4,
    timeSigDenominator: 4,
    recordDir: "",
    settings: { metronome: false, countIn: 0 },
    groups: [],
    tracks: [
      {
        id: "t",
        name: "t",
        clips: [
          {
            id: "c",
            type: "midi",
            name: "c",
            start: 0,
            length: 8,
            notes: [{ time: 0, duration: 0.25, key: 57, vel: 1, channel: 1 }],
          },
        ],
        plugins,
      },
    ],
    masterPlugins: [],
  };
}

/** RMS of the mix between two times, in seconds, both channels. */
function rms(file: string, from: number, to: number): number {
  const w = readWav(file);
  const a = Math.floor(from * w.rate);
  const b = Math.min(w.frames, Math.floor(to * w.rate));
  let e = 0;
  let n = 0;
  for (let f = a; f < b; f++)
    for (let c = 0; c < w.channels; c++) {
      const x = w.at(f, c);
      if (!Number.isFinite(x)) throw new Error(`${file}: a sample that is not a number`);
      e += x * x;
      n++;
    }
  return n ? Math.sqrt(e / n) : 0;
}

const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));

async function windows(label: string, reverb: Parameters<typeof doc>[0]) {
  const out = await renderProject(doc(reverb));
  const file = out.files[0];
  const w = {
    note: db(rms(file, 0, 0.125)),
    early: db(rms(file, 0.6, 1.2)),
    late: db(rms(file, 2.4, 3.2)),
  };
  console.log(
    `${label.padEnd(24)} note ${w.note.toFixed(1)} dB  0.6–1.2 s ${w.early.toFixed(1)} dB  2.4–3.2 s ${w.late.toFixed(1)} dB`,
  );
  return w;
}

function expect(ok: boolean, what: string) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) process.exitCode = 1;
}

async function main() {
  const dry = await windows("no reverb", null);
  for (const [type, params] of [
    ["Dragonfly Hall", { "Early Level": 10, "Late Level": 50, Decay: 2 }],
    ["Dragonfly Room", { "Early Level": 25, "Late Level": 100 }],
    ["Dragonfly Plate", { Decay: 1.5 }],
    ["Dragonfly Early", {}],
  ] as const) {
    const w = await windows(type, { type, params: { ...params } });
    // The 4osc's own release is gone by 0.6 s; what is left is the reverb's.
    if (type !== "Dragonfly Early") {
      expect(w.early > dry.early + 20, `${type} rings after the note stops`);
      expect(w.late < w.early - 6, `${type} dies away`);
    } else {
      expect(w.note > dry.note - 6, `${type} plays the note through`);
    }
  }
  const dark = await windows("Hall, Late Level 0", {
    type: "Dragonfly Hall",
    params: { "Early Level": 0, "Late Level": 0, Decay: 2 },
  });
  expect(dark.early < dry.early + 6, "Hall with both levels at 0 leaves no tail");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
