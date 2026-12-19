// scaffold_files.rs — the text of a new arrangement or video project's files, as the file service lays them down: chain files, one lane file per lane.
// A reader would get wrong the `<idN>` marks: they are the lane and node ids a scaffold mints, numbered in the order the goldens hold.

/// The files the arrangement and the video archetype share, project-relative; `project.k7x` is built in `scaffold.rs`.
pub const ARRANGEMENT: &[(&str, &str)] = &[
    (
        "settings.k7x",
        r####"metronome(false)
count_in(1)
"####,
    ),
    (
        "tracks/melody.k7x",
        r####"// The melody lane. `@meta/track` holds events written down here — each one naming a
// sequence or a clip, and leaving by the lane's midi or audio output accordingly.
extends("@meta/track")
events([ref("melody").start("1:1:1")])
"####,
    ),
    (
        "tracks/live.k7x",
        r####"// A group lane: no material and no signal of its own, just members.
extends("@meta/group-track")
tracks(["pad", "kit"])
"####,
    ),
    (
        "tracks/pad.k7x",
        r####"// A GENERATED lane: its clips are streamed from the pattern while the transport rolls,
// which is why it says `strudel` where an authored lane says `events`.
extends("@meta/strudel-track")
strudel("algo/pattern.strudel")
"####,
    ),
    (
        "tracks/kit.k7x",
        r####"// The other half of the same pattern. Nothing here says "audio": an event whose sound
// resolves to a sample plays as one, every other event plays as a note.
extends("@meta/strudel-track")
strudel("algo/pattern.strudel")
"####,
    ),
    (
        "sequences/melody.k7x",
        r####"notes([
  t(0).d(1).k(60),
  t(1).d(1).k(62),
  t(2).d(1).k(64),
  t(3).d(1).k(65),
  t(4).d(1).k(67),
  t(5).d(1).k(69),
  t(6).d(1).k(71),
  t(7).d(1).k(72),
])
"####,
    ),
    (
        "algo/pattern.strudel",
        r####"// A live Strudel (TidalCycles-in-JS) pattern, linked by the "pad" and "kit"
// tracks. While the transport plays it streams onto them, locked to the beat —
// edit + save to hear it change live.
//
// `.label(...)` names the lane a part plays on. A label matching a strudel
// lane's name lands there — "Pad" on the "pad" lane, so it plays through that
// lane's chain and mixer strip. A label no lane declares still plays, on a
// live track named after it; so does an unlabelled part, bucketed by orbit.
//
// What `s(...)` means depends on WHICH lane module the lane extends: a waveform
// on "pad" (a sequence lane — its chain brings the instrument), a sample name on
// "kit" (an audio lane) — the bundled kit, your project `samples/` folder, or
// $DIRT_SAMPLES.
stack(
  note("c e g c5").s("sawtooth").slow(2).label("Pad"),
  sound("bd hh sn hh").label("Kit"),
)
"####,
    ),
    (
        "curves/.gitignore",
        r####"# Keeps curves/ in the repository while it is still empty.
# Intentionally ignores nothing — a pattern here would hide the curves themselves.
"####,
    ),
    (
        "surfaces/timeline.k7x",
        r####"// The ARRANGEMENT — the timeline, and the transport that rolls through it.
//
// Delete this file and the song still compiles and still plays; you simply have no lanes
// on screen. `split` puts it in the layout, sharing the window with the graph beneath —
// the only layout a timeline draws in. See apps/k7-daw-wasm/song/docs/surfaces.md.
type("timeline")
layout("split")
"####,
    ),
];

/// The arrangement's chain files: the `hall` and `plate` buses, lanes `melody`, `pad`, `kit`, `live`, the Surge XT synths of the first two, each lane's strip, the master run; ids 1 to 17 are minted, the first one kept by no file.
pub const ARRANGEMENT_CHAINS: &[(&str, &str)] = &[
    (
        "chains/hall.k7x",
        r####"steps([
  id("<id9>").extends("@k7-core/audio/reverb").engine("dragonfly-hall").engines({
    "dragonfly-hall": { params: { Size: 30, Predelay: 8, Diffuse: 90, Decay: 1.7, "Low Cut": 150, "High Cut": 7600 } },
  }),
  to([chain("MIX")]),
])
"####,
    ),
    (
        "chains/plate.k7x",
        r####"steps([
  id("<id8>").extends("@k7-core/audio/reverb").engine("dragonfly-plate").engines({
    "dragonfly-plate": { params: { Algorithm: 1, Predelay: 0, Decay: 0.6, "Low Cut": 200, "High Cut": 13000, Dampen: 7000 } },
  }),
  to([chain("MIX")]),
])
"####,
    ),
    (
        "chains/kit.k7x",
        r####"start(true)
steps([
  id("<id4>").track("kit"),
  id("<id15>").extends("@k7-core/audio/eq").engine("parametric").engines({
    parametric: { params: { "Low Freq": 70, "Low Gain": 2, "Low Mid Freq": 400, "Low Mid Gain": -3, "High Mid Freq": 5000, "High Mid Gain": 2, "High Freq": 10000, "High Gain": 1.5 } },
  }),
  id("<id16>").extends("@k7-core/audio/compressor").output_volume(3).engine("tracktion").engines({
    tracktion: { params: { Threshold: 0.35, Ratio: 0.75, Attack: 10, Release: 80 } },
  }),
  id("<id17>").extends("@k7-core/audio/channel-saturator").engine("channel-7").engines({
    "channel-7": { params: { "Console Type": 0.5, Drive: 0.2 } },
  }),
  to([chain("MIX")]),
])
"####,
    ),
    (
        "chains/live.k7x",
        r####"start(true)
steps([id("<id5>").track("live")])
"####,
    ),
    (
        "chains/master.k7x",
        r####"start("MIX")
steps([to([chain("OUT")])])
"####,
    ),
    (
        "chains/melody.k7x",
        r####"start(true)
steps([
  id("<id2>").track("melody"),
  id("<id6>").extends("@k7-core/instruments/synth/surge-xt").base("Leads/Classic Lead 1"),
  id("<id10>").extends("@k7-core/audio/eq").engine("parametric").engines({
    parametric: { params: { "Low Freq": 150, "Low Gain": -5, "Low Mid Freq": 350, "Low Mid Gain": -2, "High Mid Freq": 3000, "High Mid Gain": 2.5 } },
  }),
  id("<id11>").extends("@k7-core/audio/compressor").output_volume(2).engine("tracktion").engines({
    tracktion: { params: { Threshold: 0.45, Ratio: 0.667, Attack: 15, Release: 120 } },
  }),
  id("<id12>").extends("@k7-core/audio/channel-saturator").engine("channel-7").engines({
    "channel-7": { params: { "Console Type": 1, Drive: 0.15 } },
  }),
  to([chain("MIX").level(1), chain("plate").level(0.25), chain("hall").level(0.2)]),
])
"####,
    ),
    (
        "chains/pad.k7x",
        r####"start(true)
steps([
  id("<id3>").track("pad"),
  id("<id7>").extends("@k7-core/instruments/synth/surge-xt").base("Pads/MKS-70 Warm Pad"),
  id("<id13>").extends("@k7-core/audio/eq").engine("parametric").engines({
    parametric: { params: { "Low Freq": 200, "Low Gain": -6, "Mid Freq": 1000, "Mid Gain": -1.5, "High Mid Freq": 3500, "High Mid Gain": -2 } },
  }),
  id("<id14>").extends("@k7-core/audio/compressor").output_volume(2).engine("tracktion").engines({
    tracktion: { params: { Threshold: 0.4, Ratio: 0.5, Attack: 50, Release: 300 } },
  }),
  to([chain("MIX").level(1), chain("hall").level(0.35)]),
])
"####,
    ),
];

/// What the video archetype adds beside the arrangement's shared files.
pub const VIDEO_EXTRA: &[(&str, &str)] = &[
    (
        "surfaces/viewport.k7x",
        r####"// The FRAME — the video lanes composited with WebGL, drawn against the playhead.
//
// `floating` is the only layout it draws in: a window over whichever page is on screen,
// moved by its title bar and sized by its corner. `ui viewport` shows or hides it; hidden,
// it keeps its GL context and its <video> per layer, so showing it again costs nothing.
//
// Delete this file and the lanes still compile and still draw on the timeline — nothing
// composites them. See apps/k7-daw-wasm/song/docs/surfaces.md.
type("viewport")
layout("floating")
"####,
    ),
    (
        "clips/sample.k7x",
        r####"// A SOURCE, not a placement: this says which file, and a picture lane says where it goes.
// One clip file can be placed any number of times, on any number of lanes.
source("clips/sample.mp4")
"####,
    ),
    (
        "tracks/main.k7x",
        r####"// A lane of picture. Every time here is DECIMAL SECONDS — picture is cut against the
// wall clock, where the lanes above are placed in bars against the tempo. Both are drawn
// on the one timeline, whose ruler reads either (the clock button in its header).
//
// Re-typing `tempo` therefore slides the GRID under this shot rather than moving it:
// the file says seconds, and seconds is what it keeps saying.
//
// `length(0)` runs to the end of the source; `from` trims the head. Muting it
// HIDES it — there is no sound on a picture lane.
extends("@meta/picture-track")
frame([0, 0, 1280, 720])
events([ref("sample").start(0).length(6).from(0)])
"####,
    ),
];

/// The video archetype's chain files: the arrangement's, two ids later, with the `main` lane and the picture's run; ids 1 to 19 are minted, the first two kept by no file.
pub const VIDEO_CHAINS: &[(&str, &str)] = &[
    (
        "chains/hall.k7x",
        r####"steps([
  id("<id11>").extends("@k7-core/audio/reverb").engine("dragonfly-hall").engines({
    "dragonfly-hall": { params: { Size: 30, Predelay: 8, Diffuse: 90, Decay: 1.7, "Low Cut": 150, "High Cut": 7600 } },
  }),
  to([chain("MIX")]),
])
"####,
    ),
    (
        "chains/plate.k7x",
        r####"steps([
  id("<id10>").extends("@k7-core/audio/reverb").engine("dragonfly-plate").engines({
    "dragonfly-plate": { params: { Algorithm: 1, Predelay: 0, Decay: 0.6, "Low Cut": 200, "High Cut": 13000, Dampen: 7000 } },
  }),
  to([chain("MIX")]),
])
"####,
    ),
    (
        "chains/kit.k7x",
        r####"start(true)
steps([
  id("<id5>").track("kit"),
  id("<id17>").extends("@k7-core/audio/eq").engine("parametric").engines({
    parametric: { params: { "Low Freq": 70, "Low Gain": 2, "Low Mid Freq": 400, "Low Mid Gain": -3, "High Mid Freq": 5000, "High Mid Gain": 2, "High Freq": 10000, "High Gain": 1.5 } },
  }),
  id("<id18>").extends("@k7-core/audio/compressor").output_volume(3).engine("tracktion").engines({
    tracktion: { params: { Threshold: 0.35, Ratio: 0.75, Attack: 10, Release: 80 } },
  }),
  id("<id19>").extends("@k7-core/audio/channel-saturator").engine("channel-7").engines({
    "channel-7": { params: { "Console Type": 0.5, Drive: 0.2 } },
  }),
  to([chain("MIX")]),
])
"####,
    ),
    (
        "chains/live.k7x",
        r####"start(true)
steps([id("<id6>").track("live")])
"####,
    ),
    (
        "chains/main.k7x",
        r####"start(true)
steps([id("<id7>").track("main")])
"####,
    ),
    (
        "chains/master.k7x",
        r####"start("MIX")
steps([to([chain("OUT").level(1), chain("RENDER").port("audio").level(1)])])
"####,
    ),
    (
        "chains/melody.k7x",
        r####"start(true)
steps([
  id("<id3>").track("melody"),
  id("<id8>").extends("@k7-core/instruments/synth/surge-xt").base("Leads/Classic Lead 1"),
  id("<id12>").extends("@k7-core/audio/eq").engine("parametric").engines({
    parametric: { params: { "Low Freq": 150, "Low Gain": -5, "Low Mid Freq": 350, "Low Mid Gain": -2, "High Mid Freq": 3000, "High Mid Gain": 2.5 } },
  }),
  id("<id13>").extends("@k7-core/audio/compressor").output_volume(2).engine("tracktion").engines({
    tracktion: { params: { Threshold: 0.45, Ratio: 0.667, Attack: 15, Release: 120 } },
  }),
  id("<id14>").extends("@k7-core/audio/channel-saturator").engine("channel-7").engines({
    "channel-7": { params: { "Console Type": 1, Drive: 0.15 } },
  }),
  to([chain("MIX").level(1), chain("plate").level(0.25), chain("hall").level(0.2)]),
])
"####,
    ),
    (
        "chains/pad.k7x",
        r####"start(true)
steps([
  id("<id4>").track("pad"),
  id("<id9>").extends("@k7-core/instruments/synth/surge-xt").base("Pads/MKS-70 Warm Pad"),
  id("<id15>").extends("@k7-core/audio/eq").engine("parametric").engines({
    parametric: { params: { "Low Freq": 200, "Low Gain": -6, "Mid Freq": 1000, "Mid Gain": -1.5, "High Mid Freq": 3500, "High Mid Gain": -2 } },
  }),
  id("<id16>").extends("@k7-core/audio/compressor").output_volume(2).engine("tracktion").engines({
    tracktion: { params: { Threshold: 0.4, Ratio: 0.5, Attack: 50, Release: 300 } },
  }),
  to([chain("MIX").level(1), chain("hall").level(0.35)]),
])
"####,
    ),
    (
        "chains/picture.k7x",
        r####"start("RENDER")
steps([to([chain("VIDEO_OUT")])])
"####,
    ),
];
