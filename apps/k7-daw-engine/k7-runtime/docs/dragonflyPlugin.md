# dragonflyPlugin.md — Dragonfly Reverb's four models as built-ins

`DragonflyPlugin` plays one of [Dragonfly Reverb](https://github.com/michaelwillis/dragonfly-reverb)'s
four models, each a built-in of its own: **Dragonfly Hall**, **Dragonfly Room**, **Dragonfly Plate**
and **Dragonfly Early** (`studio_dragonfly_hall`, `_room`, `_plate`, `_early`). The library's
`@k7-core/audio/reverb` offers them as engines, and its default is the hall.

## Why Dragonfly

Tracktion's own reverb is a Freeverb from 1999, and the AirWindows reverbs Tracktion vendors are
older, lo-fi ones. A mix's send bus needs a natural hall and a plate, which is what a DAW's own
reverb gives. Dragonfly is the free algorithmic reverb with that range: hall, room, plate and early
reflections, built on Freeverb3's better algorithms, with presets made by its author. It is GPLv3,
which is this engine's licence too (`../LICENSE`).

Convolution was the other way to get a real space, and the engine already hosts Tracktion's
convolver. It needs a library of impulse responses under a free licence, and it gives one fixed
space per file where an algorithm has a decay, a size and a damping to turn.

## What is built, and from where

**A commit of master, past 3.2.10**, pinned in `../CMakeLists.txt` as GitHub's archive of it: it
carries the fix that builds the pink-noise generator a little at a time instead of all in one
callback. The archive holds no submodule, and none is needed.

**Only the DSP**: each model's `DSP.cpp` and the seventeen Freeverb3 files they use, the list
upstream's Makefiles give. DPF, the UI, the artwork and the plugin wrappers are never compiled.
`engine/dragonfly/` builds them into `studio_dragonfly`, a JUCE-free library behind
`DragonflyCore.h`, as Surge and the eurorack cores are built.

## Four models in one binary

Every model's `DSP.cpp` declares the same class, `DragonflyReverbDSP`, and its own `Parameters`
enum, `PARAMS` table and presets: four plugins were never meant to share a binary. Each is compiled
in a translation unit of its own (`Hall.cpp`, `Room.cpp`, `Plate.cpp`, `Early.cpp`) inside a
namespace of its own. The headers they share must be seen once before that namespace opens, or they
land inside it: `ModelPrelude.h` includes them first, and each model file includes the Freeverb3
headers its DSP needs.

The two DPF headers the DSP files include are replaced by `shim/`: `d_isNotEqual`, the one helper
they use, and a denormal guard that does nothing because `applyToBuffer` already holds
`juce::ScopedNoDenormals`.

**The library is C++14.** Freeverb3 declares `throw(std::bad_alloc)` on its allocating functions,
which C++17 refuses. The files around it are written to C++14 to match.

## The parameters are Dragonfly's own

Each knob keeps Dragonfly's label, unit and range (`%`, `m`, `ms`, `Hz`, `s`), so its panel, its
presets and its manual all read the same. A parameter's id is Dragonfly's symbol. Plate's
`Algorithm` and Early's `Program` are discrete with named states, so they show as a dropdown.

**`Dry Level` and `Wet Level` are held.** A module's `mix:` is a blend the engine makes around the
plugin ([mix.md](mix.md)), so it holds a parameter named *dry* at its minimum and one named *wet* at
its maximum. Hall and Room have no *wet*: their `Early Level` and `Late Level` are the reverb's own
balance, and the library's engines set them so that the four reach roughly the same level on a send
bus. Measured with noise into the hall at its default preset, `Early Level` 10 and `Late Level` 50
give about −8 dB of reverb against the input.

The plugin's defaults are upstream's default preset (Hall: *Small Clear Hall*, Room: *Medium Clear
Room*, Plate: *Bright Plate*), so a plugin named directly sounds as Dragonfly does on first load.

## What it does not do

- **Some knobs allocate.** Freeverb3 resizes its delay lines when the size or the sample rate
  changes, and Dragonfly applies a knob on the thread that runs the DSP. Turning `Size` while
  playing therefore allocates on the audio thread, as it does in Dragonfly itself. The DSP is built
  and the rate set in `initialise`, never in `applyToBuffer`.
- **Its tail length is an estimate.** `getTailLength` is the decay times 2.5, since Hall's low band
  can decay that much longer, plus the predelay. Early has no decay and says half a second.
- **Two channels at most.** A mono input feeds both sides, and a mono output takes the left.

A stop, a panic or a seek clears the tail at the next block (`SeekRelease.cpp`, [panic.md](panic.md)).

`scripts/dragonfly.ts` renders a short note into each model and checks the tail rings, then decays
([renderHarnesses.md](renderHarnesses.md)).
