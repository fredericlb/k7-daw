# Instruments

## _modules/<type>/<name>/module.k7x

A module — its own folder named for the module (the folder IS the name; there's no `name:`), holding module.k7x: a flat struct with no `package` clause. Its kind + input port come from the type folder (instruments / audio / transformers). It carries a plugin (or a rack) inline; the control grid it draws on the graph is a separate file in the same folder, ui.k7x (below). A <name>.vstpreset in the folder overrides state.

```k7x schema=Module
// _modules/instruments/synth/module.k7x — a midi→audio instrument
plugin({ type: "internal", name: "4osc" })
// params({
//   "Filter Freq": 69,
//   model: "jcm800.nam", // a file the module carries, in its own assets/ folder
// })
```

`OUT` is the interface — a built-in name, not a module: list it as a destination and it is
there, no file anywhere. `MIX`, `CUE`, and on a project with a viewport `RENDER` and
`VIDEO_OUT`, are the same.

### A note on the graph

A **doc module** is a note: one input, no output, and one field — `content`, free multiline text
drawn on the node exactly as you write it. Wire it from whatever it is about, and it says so
where you are already looking.

Every note is a **node of `@meta/doc`**, which is built in: there is no module file to
create, so a note costs one file — its node.

```k7x schema=Module
// nodes/notes-amp.k7x — one note
extends("@meta/doc")
content(`The NAM pulls hard: -6 dB before it,
or it clips on the attacks.
`)
```

…then wire it in `graph.k7x`, like anything else:

```
modules:
  ampli: [ reverb, notes-amp ]
```

Notes are **shown by default**. They sit in the signal path, so when the prose gets in the way of
reading the graph, the command `ui notes` hides them, and runs again to show them.

> There is no `docs:` and no `todos:` field on a module or a track, and no Docs panel to read
> one: a file carrying either does not open. Move the prose into a `#` comment, or into a note
> if it is about the signal.

A live interface input is a NODE, not a module — this song's own wiring, never shared with
another project (`node new io/IN <name>` makes one). It carries `io: in` and `channel:` — a
channel number, a pair for a stereo input, or one of the labels from your preferences — plus two
optional settings for what the input does before anything else sees it. It names no track: an
input lands on the track at the head of the run it sits in. See [Chains](#syntax-chains).

`monitor:` says whether you hear it. Write `true` or `false` for the everyday answer; the three-state spelling (`off` / `auto` / `on`) is there because **auto** — the default — is neither: it means audible only once the track is armed.

`gain:` is an input trim in dB, `0` being unity. A guitar into a line input usually wants some; a hot synth wants less. It is applied at the interface, so it lands ahead of every module in the chain — and, like the monitor mode, it belongs to the physical input: two tracks on one input share it.

```k7x schema=Module
// nodes/in-1.k7x — one physical input, this song's own
io("in")
channel([1])
monitor(true) // hear it whether or not the track is armed
gain(6) // …and trim it 6 dB on the way in
```

An `io: camera` module is a live **picture** source — a webcam. It carries `camera:`, the name of the camera as your machine reports it, and nothing else. Wire it to a picture lane and that lane draws the lens instead of its shots; the lane keeps its rectangle in the viewport, its `mute`, and any effects over it.

Written by NAME and not by a device id on purpose: an id is different in every browser and changes on its own, so a project carrying one would show a black rectangle on the next machine. A camera this machine has not got falls back to the default one and says which ones it does have. Leave `camera:` out and you get whichever camera your machine calls default, which is what a new node does.

The card on the chains graph lists the cameras your browser can see, so the ordinary way to set this is to pick one there rather than to type it.

A camera needs **no picture lane at all**. On its own it draws a layer of its own, filling the frame, and no lane has to exist for it — the document authors none, which is the point. Give it a `frame:` to place it instead: `[x, y, w, h]` in viewport pixels, so two cameras can sit side by side. Wire it to a picture lane instead and that lane draws the lens, keeping its own rectangle and its effects.

```k7x schema=Module
// nodes/cam.k7x — a webcam. Put it in graph.k7x and it draws itself.
extends("@meta/CAM")
camera("Logitech BRIO") // leave it out for whichever is default
frame([40, 40, 320, 180]) // …and leave THIS out to fill the frame
```

> An export leaves a camera out. A render walks the timeline frame by frame, and a live picture has no frame at a given moment — what it would record is whatever the lens happened to be showing while the encoder ran.

## _modules/<type>/<name>/module.k7x — a NAM amp and its level

A `.nam` profile is trained at whatever level its author played at, and it records that level in the file. Nothing makes two profiles agree, so a model can play back several dB below what went in — which sounds like the amp doing nothing at all. `Normalize` (off/on, **on** by default) levels the profile to a fixed reference using its declared loudness, so swapping one amp for another stops being a volume change. The trims around it are the ones EVERY module has: `input_volume:` and `output_volume:`, in dB from −60 to +12, set by k7 itself before and after the plugin — so they read and turn the same on any module, and the plugin's own `Input` and `Output` stay where the plugin put them (k7 refuses a module that sets them). The input one is a tone control as much as a level one — how hard you hit a modelled amp is half of what it sounds like. An effect also has `mix:`, 0 all dry to 1 all wet, the same way. A profile that declares no loudness gives `Normalize` nothing to work from, and the module shows a warning saying so.

The same module plays two kinds of model, told apart by the file: a `.nam`, and the `.json` models made by AIDA-X or GuitarML's Proteus. A `.nam` is one setting of an amp, captured. An AIDA-X or Proteus model can be trained with the amp's KNOBS as well, gain or tone, so turning them really changes the amp rather than the level going in. The module carries three for that, `Knob 1` to `Knob 3`, 0 to 1, which reach the model in the order it was trained with and do nothing on a model without knobs. The panel shows only the knobs the loaded model has: none for a `.nam`, as many as an AIDA-X or Proteus model was trained with — its `widgets.js` decides, from what k7 reads in the file (see the lcdscreen section below). What each one is depends on the model, so they are drawn as Knob 1–3, and a copy of the module made for one model is where they get their names. In the **Model** picker each file is tagged **NAM** or **AIDA**, the latter for any `.json`. A model can sit in the module's own `assets/` folder, or in a library's `models/` folder, shared by every module that plays it: the second is written with the library's name first, `model: "@k7-core/guitarml proteus/TS9_DriveKnob.json"`, the way a cabinet IR is. The k7-core library's `models/` comes with GuitarML's Proteus tone library and a set of AIDA-X captures (its `SOURCES.md` says where each comes from and under what licence), and you add your own by dropping `.nam` or `.json` files on that folder in the Libraries tab. These models declare no loudness, so `Normalize` leaves them at their trained level and says nothing; set the level with the trims.

A NAM capture is often the amp without its cabinet, which sounds like no speaker ever made. `ir:` names a **cabinet IR** the module plays after the model: a sound file in one of your libraries' `irs/` folders, written `@<library>/<path>`. The **Cabinet** picker on the module's panel lists every IR your libraries hold, and the **Model** picker beside it the module's `.nam` files; leave `ir:` out for no cabinet. The IR is levelled like the model is, so trying another cabinet does not change the volume. The k7-core library's `irs/` comes with a Fender Deluxe Reverb combo, Jester's Brutal Pack (a recorded 4x12 closed-back cabinet) and Darwin's Cat's synthesized 4x12 and 2x12 cabinets, which carry more low end than the combo (its `SOURCES.md` says where each comes from and under what licence; IR: Darwin's Cat, darwinscat.com). A library's `samples/` folder sits beside `irs/`, for sound files a song picks the same way.

```k7x schema=Module
// _modules/audio/amp/module.k7x — a Neural Amp Modeler with its levels set
plugin({ type: "internal", name: "Neural Amp Modeler" })
params({
  model: "Two-Rock/overdrive.nam", // a .nam, or an AIDA-X / Proteus .json, in this module's own assets/
  ir: "@k7-core/fender deluxe verb/DELUXE REVERB OXFORD - BIG.wav", // a cabinet, from a library's irs/
  Normalize: 1, // 0 turns it off and leaves the profile at its trained level
})
input_volume(3) // hit it 3 dB harder
output_volume(-1.5)
```

## _modules/<type>/<name>/module.k7x — the eurorack modules

Eight modules come with the engine, built from the open-source firmware of Mutable Instruments' eurorack modules, by Émilie Gillet (MIT licence). There is nothing to install, and they play the same everywhere the engine runs, the phone included. Each is named `mu-` and the original module's name:

| name | what it is | plays |
|---|---|---|
| `mu-plaits` | 24 synthesis models: analog, FM, wavetable, chords, speech, strings, drums… | notes, 8 voices |
| `mu-braids` | its predecessor: 47 shapes, with bit and sample-rate reduction | notes, 8 voices, an envelope each |
| `mu-rings` | modal and string resonators, and a hidden string synth | notes strum it; the track's audio excites it |
| `mu-elements` | a bow, a breath and a mallet on a resonator, with its reverb | notes, one at a time; the track's audio excites it too |
| `mu-tides` | a sculpted slope at audio rate, spread over four outputs | notes, 8 voices, an envelope each |
| `mu-peaks` | kick, snare, hi-hat and an FM drum | the General MIDI drum notes; the FM drum on every other note |
| `mu-clouds` | grains, stretches, loops and spectral freezes of the track's audio | an effect; a note fires a grain |
| `mu-warps` | cross-modulation and a vocoder between two signals | an effect: the track modulates; the carrier is its own oscillator, played by notes, or the track wired to its second input |

A menu parameter (`Model`, `Shape`, `Mode`…) takes the position of its entry, from 0, as its value.

```k7x schema=Module
// _modules/instruments/bells/module.k7x — the modal resonator model, struck
plugin({ type: "internal", name: "mu-plaits" })
params({
  Model: 20, // Modal resonator
  Harmonics: 0.3,
  Timbre: 0.7,
  Decay: 0.8,
  Envelope: 1, // ping: struck, and left to ring
})
```

## _modules/<type>/<name>/module.k7x — dsp: a module whose DSP is written as data

A module of type `dsp` gets its audio from a **description** rather than from code compiled into the engine. There is nothing to name: the type says the DSP is in **`dsp.k7x`, in the module's own folder**, and that is the whole rule. A module is a directory you can copy or share, and the source travels with it.

The file is k7x data: it is read, never run. It lists the parameters and the graph of blocks the engine runs, in order:

```k7x exempt="a dsp.k7x has no schema: the song crate decodes it"
// _modules/audio/wah/dsp.k7x
params({
  Rate: { min: 0.05, max: 10, default: 2 },
  Depth: { min: 0, max: 8, default: 4 },
  Centre: { min: 0.5, max: 12, default: 5 },
})
graph([
  input().as("dry"),
  aadd(amul(lfo("sine", "Rate"), "Depth"), "Centre").as("time"),
  output(aadd("dry", delay("dry", "time", 20))),
])
```

```k7x schema=Module
// _modules/audio/wah/module.k7x — beside dsp.k7x
plugin({ type: "dsp" })
params({ Depth: 3 })
```

A name in quotes reads a parameter, a block named above it with `.as("x")`, a feedback wire declared with `wires("fb")` (written by a `delay` or `allpass` ending in `.into("fb")`), or `"sr"`, the sample rate. A block inside a block is emitted first. `.repeat(3)` puts the same block three times in series. The parameters come from the file, so two modules with different graphs are two different-looking devices of the same plugin type — knobs, dropdowns and drag-to-bind all work without the engine knowing anything about them.

The file is **decoded** every time the project compiles, which costs microseconds, so there is nothing to rebuild and nothing to cache. A file that does not read plays the sound through untouched and says which line is wrong: `line 3: graph[1].output[0].amul[0]: "dyr" names nothing`. A loop, a function or a computed number is not in the vocabulary.

The older type `jsdsp`, with a `jsdsp.ts`, is not built any more: it plays the `jsdsp.json` beside it, and a module with none passes the sound through. Write its graph as a `dsp.k7x` and change its type to `dsp`.

Nodes run in four phases per block: `envelope` follows the input per sample; `todb`/`lerp`/`linmap`/`geolerp`/`clamp`/`select`/arithmetic/`glide` are once-per-block scalar maths; `biquad`/`gain`/`mix` transform the audio a block at a time; and `input`/`output`/`delay`/`lfo`/`amul`/`aadd`/`saturate` run in a per-sample loop, where reading a wire written later in the list yields the previous sample — the unit delay a feedback loop is built on.

## _modules/<type>/<name>/module.k7x — more than one input

The type folder gives a module its ports: one audio in for `audio/`, one midi in for `instruments/`. That makes the folder decide how many cables a module takes, which is not what a folder is for — a crossfade is an audio effect like any other and needs **two** audio inputs. A module can name its own instead, with `inputs:` and `outputs:`. Declare neither and the folder's defaults apply, which is every module written so far; the two lists are independent, so you can name your inputs and inherit your outputs.

`mandatory` is an input's business — an output is offered, never required — and defaults to true, so a port you bothered to name has to be fed unless you say otherwise. A crossfade's second input is exactly the case for `mandatory: false`: wiring one side and leaving the other silent is a legitimate state, not a half-built chain.

```k7x schema=Module
// _modules/audio/crossfade/module.k7x — two audio inputs, one output
plugin({ type: "dsp" })
inputs([name("a").type("audio"), name("b").type("audio").mandatory(false)])
outputs([name("out").type("audio")])
params({ Mix: 0.5 })
```

A chain carries one signal, so the second input has to arrive from somewhere else: a destination names the port it lands on, `crossfade#b`. See [Chains](#syntax-chains). In the DSP source the ports are read by index, in the order declared — `input(0)` is `a`, `input(1)` is `b`.

On the graph each port is a socket on the node's edge. Mandatory ones are drawn from the start; past those, one free socket appears beyond the last one you have wired, so a module offers its next input without presenting a row of empty holes.

## _modules/shaders/<name>/module.k7x — GLSL over the picture

A module in `shaders/` takes an **image**, gives back an image, and accepts an **optional audio input** whose live level reaches the shader as `uAudio`. It is the only module whose ports carry two different signals, and that is what it is for: a picture that moves with the sound.

What it *does* is GLSL, in a `shaders/` folder beside the module file — one folder per shader, each holding a `vertex.glsl` and a `fragment.glsl`. `shader:` picks which one runs. A shader is a folder rather than a file because it is a **pair**: swap the fragment and keep the vertex and you have a different effect on the same geometry. A folder missing one of the two is not offered at all.

```
_modules/shaders/glow/
  module.k7x
  ui.k7x
  shaders/pulse/{vertex,fragment}.glsl
  shaders/ripple/{vertex,fragment}.glsl
```

Every shader gets the same uniforms: `uTex` (the picture coming in), `uAudio` (0..1, the wired lane's level over −60..0 dB, and 0 with nothing wired), `uTime` (the transport's position in seconds), `uResolution`, `uPresence` (how much of the shot is on screen — 1, except while a fade runs the shot through this shader, where it rises from 0 on the way in and falls to 0 on the way out), and `uP1`..`uP4` — the four knobs, each 0..1. They are numbered rather than named because the module cannot know what a shader will call its controls; what each one means is written in that shader's `fragment.glsl`.

```k7x schema=Module
// _modules/shaders/glow/module.k7x
type("shader")
shader("pulse") // a folder under this module's shaders/ — the dropdown writes it
params({
  P1: 0.6, // reaches the fragment as uP1
  P2: 0.35,
})
```

Its panel's dropdown binds `@shader` and lists **nothing**: which shaders exist is a fact about the folder, so the graph fills the entries from what it finds. Drop a folder in and it is offered, with no file to edit.

```k7x schema=UiFile
// _modules/shaders/glow/ui.k7x
cols(4)
rows(2)
widgets({
  pick: { type: "dropdown", col: 0, row: 0, colSpan: 4, bind: "@shader" },
  p1: { type: "knob", col: 0, row: 1, bind: "P1", min: 0, max: 1, step: 0.01 },
})
```

Wire it like anything else. A video lane through it shades **that layer** before it is composited; the same module on the `RENDER → VIDEO_OUT` run shades the **whole frame**. The audio input is a side input, so it names the port:

```
modules:
  drums:  [ MIX, glow#audio ]   # the kit feeds the mix AND the shader
  MIX:    [ OUT ]
  main:   [ glow ]
  glow:   [ RENDER ]
  RENDER: [ VIDEO_OUT ]
```

A node with no shader picked, one naming a folder that is not there, and one whose GLSL will not compile all do the same thing: the picture passes through untouched and the node keeps its card, its knobs and its dropdown. A shader you are halfway through writing does not take the viewport down.

## _modules/<type>/<name>/module.k7x — a COLD module

`cold: true` says the module only works on audio **already on disk**. Not "expensive": a cold module run live would not be slow, it would be *wrong*, because the answer does not exist yet. Normalisation is the plain case — the gain depends on the loudest sample, and the loudest sample may be the last one, so nothing can be produced until the whole input has been read.

Adding one to a chain whose signal does not come from a file input (`io: file`) is refused, with a message saying so, before anything is written. That is why they belong in a chain that runs over a file (`clip process`, a render of a master), rather than in a live project chain.

```k7x schema=Module
// _modules/audio/normalize/module.k7x — bring the peak to Target
cold(true)
plugin({ type: "dsp", name: "Normalize" })
params({
  Target: -1, // dBFS, 1 dB of headroom
  Peak: 0, // measured by the cold pass; 0 until it has run, so the module only attenuates
})
```

## _modules/<type>/<name>/module.k7x — a module that needs a MODEL

A separating module names its neural model like any file-valued param (`onnx:`), but 166 MB does
not travel with a library: the machine keeps it in `~/.k7/models`. `model_url:` says
where that file can be **downloaded** from, so a machine that has not got it can fetch it rather
than be told to go and find it.

Then, on a machine without the model, the module's node offers **Download model** as the first
entry of its right-click in the graph, and a cold chain using it offers the same as a link in k7's
settings (*Separation chains*) once that chain is chosen. Either one fetches the file into
`~/.k7/models` under the name `onnx:` gives it, and the node or chain works from there on. The URL
is only ever read off the module: nothing a page sends can make the machine download anything else.

```k7x schema=Module
// _modules/cold/stemsplit/module.k7x — one mix in, four stems out
cold(true)
plugin({ type: "offline", name: "Stem Split" })
params({ onnx: "htdemucs_fp16weights.onnx" })
model_url("https://models.example.org/htdemucs_fp16weights.onnx")
```

## _modules/<type>/<name>/module.k7x — a sampled instrument (SFZ)

An instrument made of recordings — a multi-sampled piano, a drum kit with velocity layers — is a
`.sfz` file and the samples it names, played by the engine's own **SFZ Player**. The module names
the `.sfz` with `sfz:`, and the instruments k7 ships are named `@instruments/<name>/<file>.sfz`:
they live on the machine the ENGINE runs on, not in a library or a project. None is downloaded until
you ask: in the desktop app or the phone app, open the **Library** page and download the ones you play from its **Instruments** section;
the command-line engine downloads the ones its config file lists under `instruments` (`["all"]` for
every one). A module whose instrument is not there is marked on its node with the
name to download, and a song opened before it lands starts to play it as soon as it does.

```k7x schema=Module
// _modules/instruments/keys/piano/module.k7x — a sampled concert grand
extends("@engine/sfz-player")
params({ sfz: "@instruments/salamander-grand-piano/Salamander Grand Piano V3.sfz" })
```

Fourteen ship today: `salamander-grand-piano` (the library's `@k7-core/instruments/keys/piano`), the
Rhodes, the Wurlitzer and the clavinet behind three engines of its `electric-keys`,
`stereo-rhodes` (the default one), `wurt` and `clavinet`, and two acoustic drum kits, engines of
`@k7-core/instruments/k7-rack`: `naked-drums` (the default, General MIDI notes, ~1.2 GB) and
`big-rusty-drums` (Karoryfer's, CC0, close to General MIDI, ~620 MB). A third engine,
`naked-drums-room`, plays the same Naked Drums through all its microphones, rooms included — bigger
and longer — on the kit's own notes for its cymbals and hi-hats rather than General MIDI's. And
six vintage **drum machines** from one ~2 MB download, Retro Drums by The Tic Tok Men, one engine
per machine: `retro-casio-sk1`, `retro-casio-rz1`, `retro-drumtraks`, `retro-yamaha-mr10`,
`retro-roland-cr8000` and `retro-mfb-512`. They are one sample per sound, with no velocity layers,
and each machine sits on its own octave of notes (the RZ-1 on 36–47, the CR-8000 on 72–83…), so a
part written for one plays silent on another's notes. Each kit is drawn as a pad per piece: click
one to hear it through the whole kit.

**An orchestra, a bass and a guitar** come the same way. Four modules of
`@k7-core/instruments/orchestra` play **VSCO 2 CE** (Versilian Studios, CC0), one engine per instrument:
`strings` (`violins` by default, `violas`, `cellos`, `contrabass`, `solo-violin`, `pizzicato`, `tremolo`,
`harp`), `brass` (`trumpet`, `horn`, `trombone`, `tuba`), `woodwinds` (`flute`, `oboe`, `clarinet`,
`bassoon`, `piccolo`) and `percussion` (`timpani`, `glockenspiel`, `marimba`, `xylophone`, `tubular-bells`).
Each family is one download, chosen in **Downloads** like the others — `vsco-strings` (~755 MB), `vsco-brass` (~330 MB), `vsco-woodwinds` (~335 MB),
`vsco-percussion` (~270 MB) — fetched file by file, so the strings never cost the brass. Every program
of the family lands, the keyswitched ones (`ViolinEns-KS.sfz`…) and the other articulations
(`CelloEnsSpic.sfz`, `TrumpetStac.sfz`…) included: a node names one under `sfz:` to play it instead.
`@k7-core/instruments/bass` holds Karoryfer's (CC0) `upright` (Meatbass, a double bass plucked — the
default), `upright-bowed` (the same bass bowed) and `electric` (Swagbass), from the downloads `meatbass`
(~255 MB) and `swagbass` (~145 MB); `@k7-core/instruments/guitar` is Karoryfer's Emily, a clean electric
guitar (`emily-guitar`, ~105 MB).

```k7x schema=Module
// _modules/instruments/cello-pizz/module.k7x — VSCO's cello section, plucked
extends("@engine/sfz-player")
params({ sfz: "@instruments/vsco-strings/CelloEnsPizz.sfz" })
```

`k7-rack` is one module for every drum kit: each **kit is an engine** of it, so a node changes
kit from its header's dropdown — and keeps its own values per kit — the way `electric-keys` changes
piano. One more engine, `samples`, is the rack whose pads are samples you choose (below). A kit's engine names its SFZ under `sfz:` and its pads under `kit:`, each a name and the note
the kit plays it on. The node draws them like a rack's pads, but they are the kit's: a pad cannot be
retargeted, renamed or given another sample. What a pad DOES have is its own level: the dB field under
it, -24 to +12, drag it or double-click to type a value. It raises or lowers that one piece without
changing how hard it is hit, so the snare can sit 3 dB over the rest of the kit and still sound like
the same stroke. It is saved on the node as `Key <note>` under `params:`, e.g. `Key 38: 3`.

```k7x schema=Module
// _modules/instruments/k7-rack/engines/my-kit/module.k7x — another kit for the rack
extends("@engine/sfz-player")
params({ sfz: "@instruments/naked-drums/Wilkinson Audio/Naked Drums/User/Naked Drums GM.sfz" })
kit({ Kick: 36, Snare: 38, HatClosed: 42, HatOpen: 46 })
```

The same kit also comes as a **rack** — one sample per piece, one hit each, at a single velocity — as
the `Naked Drums` preset of `@k7-core/instruments/k7-rack`, which switches the node to its `samples`
engine: lighter, and pads you can swap one by one,
but without the full kit's velocity layers, round-robins and hi-hat choke. A `sfz:` that is a path instead plays
that file, on the engine's machine.

**A pad — or a rack's tap — can have a chain of its own.** Right-click it and pick **Edit chain…**:
add a module and that one piece leaves the kit through it, the snare through a reverb while the kick
stays dry. The rest of the kit is untouched and still one instrument, its hi-hat choke included.
Remove the last module and the pad is back on the kit's main output. On the node it is written
`tap_outs:`, a pad's name to the subchain it feeds:

```k7x schema=Module
// a kit node whose snare goes through a chain of its own — the subchain `snare-fx` of its chain file
extends("@k7-core/instruments/k7-rack")
tap_outs({ Snare: "snare-fx" })
```

## _modules/<type>/<name>/module.k7x — a synthesizer patch (Surge XT)

**Surge XT** is a full synthesizer built into the engine: three oscillators per scene, two filters
from forty models, a dozen modulators and two effect chains. Its sound is a **patch**, an `.fxp`
file kept in the module's `base/` folder and chosen with `base:`, by its path there without the
extension. Every one of Surge's settings is a param of the module — `A Filter 1 Cutoff`, `A Osc 1 Type`,
`FX A1 Param 3`, the eight `Macro` knobs — holding the patch's value until the module sets its own.
Its panel follows Surge's layout, a page per section of each scene and two for the effects; an
oscillator's or an effect's numbered knobs mean what its type makes them, and the screen beside them
says what.

```k7x schema=Module
// _modules/instruments/synth/bass/module.k7x — one of the library's patches, its first macro turned up
extends("@k7-core/instruments/synth/surge-xt")
base("Basses/Bass 2")
params({ "Macro 1": 0.7 })
```

The library's `@k7-core/instruments/synth/surge-xt` holds 608 of Surge's factory patches, by category:
`Basses`, `Leads`, `Pads`, `Plucks`, `Polysynths`, `Keys`, `Brass`, `Winds`, `Sequences`… Each one is
also a **preset** of the module, `<Category> - <Patch>`, which is how the graph picks one: the preset
dropdown loads the patch, and drops the values you had set over the last one. A patch saved from Surge XT itself plays the same, dropped into `base/`. A
preset saved on a Surge node keeps the patch it was taken on, and applying it switches back to that
patch before setting its values.

## _modules/<type>/<name>/module.k7x — keeping the palette readable

`status:` says how the **completions** should treat this module, and nothing else. It changes no
sound and no wiring: a `hidden` module still loads, still plays, and can still be named by hand —
a completion list is an offer, never a validator.

| value | what the palette does |
|---|---|
| `listed` | offers it in the order it already had — the default, and never written |
| `favorite` | offers it **first** |
| `hidden` | does not offer it |

A library grows past the point where every module in it deserves equal billing: half are the ones
you name every day, the other half a compressor written once and a test rig kept for reference.
This is what separates them. Set it from the module builder's header, where `favorite` is drawn
"first" — what the setting does is put the module at the top of the list.

```k7x schema=Module
// _modules/audio/scratch-comp/module.k7x — kept, but out of the way
status("hidden")
plugin({ type: "dsp", name: "Compressor" })
```

Returning a module to `listed` removes the line rather than writing it, so a file that has
nothing to say about this stays a file that says nothing.

## _modules/<type>/<name>/module.k7x — extends another module

A module can inherit from another with `extends: "@ns/type/name"` — `@workspace` for one beside
it in `_modules`, `@k7-core` for one in the médiathèque, `@engine` for a scanned plugin with no file
of its own. It gets the base's plugin/params/ui/rack, overriding per key. Several modules can
extend one base.

```k7x schema=Module
// _modules/instruments/synth/module.k7x extends a shared base
extends("@k7-core/instruments/fourosc")
params({
  "Filter Freq": 69, // override just this one
})
```

## nodes/<name>.k7x — one use of a module

A project's USES of its modules live in a flat `nodes/` folder at its root, and the FILENAME names the node: a chain says `lead`, not the module it came from. The file is the same flat shape as module.k7x, says which module it uses with `extends:`, and states only what it changes. Each node keeps its own params and its own `nodes/<name>.vstpreset`, so tweaking one leaves the module and every other use alone. Merge order: extended base → the module → the node. To add one: right-click a module in the file tree → "New node…", or run `node new instruments/synth lead` — which also puts it in the graph, wired to nothing, since a node with no entry there would be drawn nowhere.

The folder is flat on purpose — a node does not mirror the folders of the thing it uses, so a use of a médiathèque module needs no local folder for it.

```k7x exempt="shows several files at once (two nodes and the chain that uses them) - not one document"
// nodes/lead.k7x — state only what this use changes
extends("@workspace/instruments/synth")
params({ "Filter Freq": 90 })

// nodes/pad.k7x
extends("@workspace/instruments/synth")
params({ "Filter Freq": 40 })

// graph.k7x — the module and both uses are separate nodes. Pointing both
// lanes at the module's own ref directly would NOT give each its own: a module
// is named once, so one name is one plugin, and the two lanes would sum into it.
modules({
  melody: ["lead"],
  pad: ["synth-pad"],
  lead: ["OUT"],
  "synth-pad": ["OUT"],
})
```

## ALTERNATIVES — a module's other sets of settings

A module can hold several sets of attributes and run one of them. A clean amp and a crunchy one,
the mix you had yesterday and the one you are trying, two arrangements of a lane's clips — they
live side by side in the same file, and switching between them is one line.

**The module's own fields are the first set.** The others go under `alternatives:`, and
`alternative:` says which is on — by name, or by position when it has none. Leave `alternative:`
out and the module runs its own fields, which is why a file that never uses this carries nothing
about it.

An alternative may set **any field a module has** — `params`, `plugin`, `ui`, a lane's `clips` —
and it states only what it CHANGES. The merge is the one a node already gets over the module
it extends: `params` merge key by key, so a set that touches `Gain` leaves `Tone` alone, while a
list replaces outright. `extends` is folded first, so the chosen set always wins.

A set can also be **another module entirely** — a Wurlitzer played by a VST on one set and a
Plaits voice on the other. Give the set its own `extends:`, and that set plays that module, with
its own knobs: nothing of the first set's plugin, params or panel comes along. Switch to the set and
run `node replace <node> <module>` to write it for you; the node keeps its name, since it is still
the same node on either set.

```k7x schema=Module
extends("@k7-core/instruments/wurli-v2") // set 1: the VST
alternative("rhodes")
alternatives([name("rhodes").extends("@workspace/instruments/rhodes")])
```

Not on a **lane**, nor on a lane's **fader**: their sets change their settings — clips, levels —
but they stay a lane and a fader. `node replace` refuses there.

Names are optional. An unnamed one answers to its number, counting the module's own fields as 1 —
so the first entry under `alternatives:` is "2". A name wins over a number. A name that matches
nothing falls back to the first rather than silencing the module.

On the graph, each set is a **badge** above the node's top-right corner, the one that is playing
lit: click another to switch to it. The last badge is a **+**, which adds a set as a copy of the one
that is on. A node with a single set shows its + only while you hover or select it. From the command
bar: `node alternative select|create|copy <node> [name]`, and a bare `select` lists them.

For a **lane**, the timeline offers the same thing where you are already looking: a small badge
beside the track icon carries the name of the set that is playing, amber while it is not the lane's
own. Click it and you get that lane's menu — switch to another set, or start one. It appears only on
a lane that has a choice, so a lane with a single set carries no badge at all.

A new set starts **empty** (`events: []`), not holding the previous set's placements. Editing
clips while a set is on changes **that set** — the first edit copies in whatever it was playing, so
the set you came from keeps what it had. A lane's colour and its `disabled` flag stay the lane's,
shared by every set.

This is not a **preset**. A preset (see PRESETS below) is a starting point you stamp into a
node's params — numeric, shared by every use of the module, and gone as a thing once applied. An alternative
is a state you switch between: both survive, one is on, and it belongs to the one module that
holds it.

```k7x schema=Module
extends("@workspace/audio/amp")
params({ Gain: 3, Tone: 5 })
alternative("crunch") // absent = the fields above
alternatives([
  name("crunch")
    .params({ Gain: 9 }), // Tone stays at 5 — a set says only what it changes
  name("clean")
    .params({ Gain: 1 })
    .plugin({ type: "vst3", name: "Twin" }), // any field, not just params
])
```

## ENGINES — one module, several ways to do it

A **compressor** is one module, whichever DSP does the compressing. Tracktion's own, a vari-mu, a
bus compressor: those are its **engines**, and you pick one on the node. Each engine is a folder
under the module's `engines/`, with its own `module.k7x`, panel (`ui.k7x`), screen
(`widgets.js`). An engine is a module in every respect except one: it is never offered
on its own, only inside the module that holds it.

```
_modules/audio/compressor/
  module.k7x               # label: Compressor, engine: tracktion
  engines/
    tracktion/  module.k7x ui.k7x widgets.js
    vari-mu/    module.k7x ui.k7x
```

The module's own `engine:` is the **default**. Leave it out and the module runs `tracktion` when it
has one, else the first by name. A node picks another with its own `engine:`, and its knobs are
kept **per engine** under `engines:`. Switching from `vari-mu` to `tracktion` and back finds the
vari-mu where you left it, and a Tracktion knob never reaches a plugin that has no such knob.

```k7x schema=Module
extends("@k7-core/audio/dynamics/compressor")
engine("vari-mu")
engines({ tracktion: { params: { Ratio: 0.3 } }, vari-mu: { params: { Intensty: 0.6 } } })
```

The node keeps its own name, label, colour, mix and automation whichever engine it runs. What
changes is the plugin, its params and its panel.

On the graph, a module with more than one engine shows a **dropdown** above the card's top-left
corner. From the command bar: `node engine <node> <name>`, and a bare `node engine <node>` lists
them. An alternative may set `engine:` like any field, so two sets can A/B two engines. In the
module builder, the strip above the editor has one tab per engine, each opening that engine's own
files, plus `module` for the module's own file, where the default is set.

## PRESETS — named settings for a module, kept beside the modules

A preset is a name and the values it sets. It is a file of its own, kept in a **presets tree**:
the workspace's `_presets/`, or a library's `presets/`. Inside either, the path says which module
it is for — the module's ref without its `@`:

```
_presets/k7/audio/dynamics/compressor/glue.k7x      # kept in this workspace
<library>/presets/k7/audio/dynamics/compressor/bus.k7x    # kept in a library, shared with every workspace
```

```k7x schema=PresetFile
// preset for @k7-core/audio/dynamics/compressor
engine("vari-mu") // only for a module with several engines
params({ Intensty: 0.6, "Output Level": 0.8 })
```

A **rack** keeps its kit in a preset too, under `rack:` — one line per pad, its note and its
sample. Only library samples (`@<library>/…`) can be kept: a pad playing `@project/…` is refused,
since no other project has that file — move the sample into a library first. Loading a kit
replaces the node's own pads rather than adding to them.

A module whose sound starts from a **base** — a Surge XT patch, a plugin's saved state — keeps it in
the preset under `base:`, and loading the preset puts the node back on that base before its values:
the numbers were set over that sound and mean it only there.

```k7x schema=PresetFile
// preset for @k7-core/instruments/synth/surge-xt
base("Pads/Bell Pad")
params({ "A Filter 1 Cutoff": 0.42, "Macro 1": 0.7 })
```

```k7x schema=PresetFile
// preset for @workspace/instruments/drums
rack({
  BD: { note: 36, sample: "@k7-core/kicks/808 deep.wav" },
  SD: { note: 38, sample: "@k7-core/snares/tight.wav" },
})
```

Every node that extends the module offers the same presets, wherever they are kept. On the graph,
the **preset** dropdown sits right of the engine dropdown: pick one to load its values onto the
node, or step through them with the two arrows after it, which load the previous or next one in the
list's order and wrap round at the ends; or type a name in its header to save the node's current values as a new preset, in the
workspace or in a library. Once one is loaded, the header offers to **update** it with what you
changed since. Loading a preset taken on another engine switches the node to that engine first.

From the command bar: `node preset apply <node> <scope> "<name>"` (a bare
`node preset apply <node>` lists them), `node preset save <node> "<name>" [scope]` and
`node preset update <node> <scope> "<name>"`, the scope being `workspace` or a library's name.

## FREEZING — one render standing in for everything upstream

Freeze a module and everything the signal passed through to get there is bounced to one wav and
plays as that wav: those lanes stop playing their clips, those modules stop being built, and the
render becomes the material. **The module itself is included** — freezing an amp gives you the
amped sound, not the sound going into it — and everything **downstream stays live**, which is the
whole difference between freezing and bouncing.

A node's **right-click menu** freezes and unfreezes it; from the command bar it is
`node freeze <node>`, the same line both ways. What it writes is `frozen:`, naming the render
it made, and the badge on the node is a snowflake: cold blue on the point, and on every node the
render already contains.

It is **refused** when something upstream also feeds a node outside the set — that signal would be
in the render *and* still playing, heard twice at a level nothing on screen explains. The message
says where to freeze instead: the point the two paths meet.

The render is a generated file (`renders/<module>.wav`). Delete it and the song simply plays live
again, which is what makes a project safe to copy without it.

```k7x schema=Module
extends("@workspace/audio/amp")
params({ Gain: 3 })
frozen("renders/amp.wav") // written by `node freeze amp`; delete it and it plays live
```

## _modules/instruments/<name>/module.k7x — rack (drum kit)

A rack instrument (`type: rack`) is a note→audio sampler, not a plugin. The module is the **sampler**; the **kit** — which note plays which sound — belongs to each **node** of it, so one rack module can be a dozen different kits across your songs. Each sound is a **tap**: a note, and the **sample** it fires.

Every sample lives in a **`samples/` folder**: a library's, which every song can pick from, or the project's own, for a sound only this song plays. A tap names it `@<library>/<path>` or `@project/<path>`. To add one, drag audio files onto a library's `samples/` folder in the editor's **Libraries** tab, or onto the project's `samples/` in its file tree: they upload there, and every tap can pick them.

The quickest way to a kit is **`module create rack`**: drop samples on a 4×4 pad grid, name the pads and the kit, choose whether the samples go to this project or a library, and it makes the node with its taps, in the graph.

```k7x schema=Module
// nodes/kit_a.k7x — one kit: the rack module, and its own taps
extends("@workspace/instruments/drums")
type("rack")
rack({
  symbols: {
    BD: { note: 36, sample: "@k7-core/kicks/808 deep.wav" },
    SN: { note: 38, sample: "@k7-core/snares/tight.wav" },
    HH: { note: 42, sample: "@k7-core/hats/closed.wav" },
  },
})
```

On the graph, a rack node draws one **tap** per sound: a pad that plays its sample when you click it and lights when the sequence reaches its note, the note under it — click it to type another — and the sample's name, which opens the picker of every sample your libraries hold. The taps are laid out by **octave**, a tab each, as a 4×3 grid of its twelve notes with the lowest at the bottom left, like a pad controller. Each empty note is a **+** that adds a sound on that note, and the octave above your highest is offered too; hover a tap for its **×**. All of it writes the node's file, never the module's — and on an [alternative](#syntax-instruments) other than the first, that set, so two sets can be two kits.

From the command bar: `node tap add <node> [name]`, `node tap note <node> <tap> <0-127>`, `node tap sample <node> <tap> "@<library>/<path>"` (or `none`), `node tap remove <node> <tap>`.

A tap may still name a `clip:` in its module's own folder, or a `rack_type: slice` rack cut windows out of one `source` — that is how racks were written before, and it still plays.

## _modules/<type>/<name>/ui.k7x — a module's panel

The control grid a module draws on its graph node, in a file of its own **beside module.k7x**, in the module's own folder. It says nothing about which module it draws, because the folder already does: move the module and its face moves, copy it and the face is copied. A module folder's other .k7x files are its nodes — ui.k7x is the one name that is neither the generic nor a node.

cols/rows is the layout; each widget sits on a cell and binds a plugin parameter by name. Drag a parameter from the module editor's Parameters pane onto a widget to bind it — the range and the label come with it. knob/slider/fader/number carry min/max; dropdown carries the named settings of a discrete parameter; waveform draws a live tap; label draws fixed text and binds nothing.

`filepicker` is the odd one: it picks a FILE the module carries rather than a number. `bind` names a file-valued parameter (`model`), and that one word decides everything — the key written, and which files are offered: an amp's `model` takes a `.nam` or an AIDA-X / Proteus `.json`. Clicking it opens a searchable tree of the module's `assets/`, its own and those of every module it extends, so a thin module that inherits a shared amp offers that amp's profiles.

`lcdscreen` is a screen the module draws itself. It binds nothing: a `widgets.js` beside `ui.k7x` returns an object keyed by widget id, and the function under a screen's id paints it on every change, given a 2D canvas, the module's live parameters, and the peak level of the signal going IN and coming OUT of the module over the last few seconds. The module editor shows a `widgets.js` tab as soon as the panel has a screen.

```js
// _modules/audio/compressor/widgets.js
export default {
  screen(lcd) {
    const { ctx, width, height, params, input, output, color } = lcd;
    ctx.fillStyle = color.ink;
    ctx.fillText(`ratio ${params.Ratio}`, 4, 12);
  },
};
```

The same file can also decide which widgets SHOW, under the reserved name `visible` — so a screen cannot be called that. It gets the module's `params`, its `assets`, and, on an amp, `ampModel`: `{ kind, knobs }`, what k7 read in the model file. It answers with widget ids; `false` hides one, and an id it leaves out stays. A `widgets.js` with only `visible` in it is fine on a panel with no screen. If it throws, every widget shows.

```js
// _modules/audio/amps/my-amp/widgets.js — only the knobs the model has
export default {
  visible: ({ ampModel }) => {
    if (!ampModel) return {}; // no model read yet: show them all
    const n = ampModel.knobs;
    return { k1: n >= 1, k2: n >= 2, k3: n >= 3 };
  },
};
```

`fader` is the mixer strip's control: vertical, with the value read out above it, and it fills whatever height its `rowSpan` gives it — so its throw is something you author rather than a fixed bar. Give it the rows to be worth using (the editor starts it at 3); one cell tall it is only a worse slider. Its drag sweeps the range over its own height, so the cap stays under the pointer. On a track's chain it also carries that track's VU beside the throw — the same signal, span and colours as the Mix panel's meter, because it is the same strip. A chain that is not a track (a bus, a disabled lane) has no one level to show, and the fader simply has no meter.

```k7x schema=UiFile
// _modules/instruments/mini/ui.k7x
cols(4)
rows(2)
widgets({
  w1: { type: "knob", col: 0, row: 0, bind: "Cutoff", min: 0, max: 135, label: "Cutoff" },
  w2: { type: "dropdown", col: 1, row: 0, bind: "Filter Type", options: [label("Low").value(0), label("High").value(1)] },
  w3: { type: "waveform", col: 2, row: 0, colSpan: 2, rowSpan: 2, source: "output" },
  w4: { type: "fader", col: 3, row: 0, rowSpan: 6, bind: "Volume", min: -60, max: 6, label: "Vol" },
  w5: { type: "lcdscreen", col: 0, row: 1, colSpan: 2 },
})
```

**Tabs.** A panel with more than fits on one page splits into **tabs**: a `tabs:` list beside `widgets`, in order, each a `name` (ten characters at most, unique) and the widgets drawn while it is open. The card draws them as a column down its left, under the header; the widgets in the top-level `widgets` are drawn on every tab — a screen, an output section. A tab's widgets use the whole grid from row 0. One tab is no tab: a panel with a single page writes no `tabs:` at all, and the column only appears with the second. Tabs are added, renamed, reordered and removed in the module editor, from the column at the grid's left.

```k7x schema=UiFile
// _modules/instruments/poly/ui.k7x
cols(4)
rows(2)
widgets({ out: { type: "knob", col: 3, row: 0, rowSpan: 2, bind: "Volume", label: "Vol" } })
tabs([
  name("Osc").widgets({ wave: { type: "dropdown", col: 0, row: 0, bind: "Wave" } }),
  name("Filter").widgets({ cut: { type: "knob", col: 0, row: 0, bind: "Cutoff", min: 0, max: 1 } }),
])
```

A panel is a file of its own rather than a `ui:` block inside `module.k7x`, so that a rebuilt `_modules/` never takes hand-drawn work with it and a plugin every song reaches for is drawn once: a panel is saved where its module is, shared library included, and that is the one edit a shared module accepts without being forked. A plugin the engine merely reports has no folder anywhere, so it has no panel until somebody makes it a module. An inline `ui:` block is still read, and a ui.k7x replaces it whole; `ui migrate` moves the inline ones out into their file.

## _modules/<type>/<name>/module.k7x — automations:

Bind a curve to a parameter. `curve` is a `@meta/curves/<id>` ref naming a curves/<id>.k7x beside the project; `param` is the parameter's display name — the same name a widget binds and `node param` addresses. A curve's polarity decides whether it sweeps the parameter's whole range or rides ± around where the knob sits.

```k7x schema=Module
automations([
  param("Filter Freq").curve("@meta/curves/sweep"),
  param("Level").curve("@meta/curves/wobble"),
])
```

## _modules/config.k7x

A SHARED module library — a folder of modules outside any one song, referenced as @<namespace>/<type>/<category>/<name>. This one file declares the namespace; everything under it is addressable by it. `k7 populate` fills such a folder from the engine's plugin scan, filing each plugin under its declared category.

```k7x schema=ModuleConfig
namespace("engine")
// then, e.g.:
//   _modules/audio/amp/neural-amp-modeler/module.k7x
// referenced from a song as:
//   extends("@engine/audio/amp/neural-amp-modeler")
```
