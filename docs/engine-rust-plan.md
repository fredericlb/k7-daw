# The engine's C++ shrunk to Tracktion's border

The C++ engine (`apps/k7-daw-engine/k7-runtime/engine/`) keeps what only Tracktion Engine and JUCE give:
the live `Edit`, the transport, the render graph, plugin hosting, the devices, offline render and time
stretching. Every rule k7 wrote itself moves to Rust, either whole or as a core behind a C++ shell.
The server layer is already Rust (`apps/k7-daw-backend/packages/k7-runtime-server`, linked as a static
library), and the C ABI under `engine/capi/` is the border this plan moves logic across.

## Tracktion stays

No Rust crate replaces Tracktion Engine. Rust has device I/O (cpal), DSP (fundsp, rubato, realfft) and
CLAP hosting (clack), but no DAW engine: no edit model, no latency-compensated multithreaded render graph,
no VST3 or AU hosting, no time stretcher at that level. Rewriting those costs months and regresses what
plays today, so the port stops at Tracktion's border. The same holds for the third-party C++ libraries the
engine wraps (NAM, RTNeural, sfizz, Surge XT, the Mutable Instruments cores): their wrappers stay C++.

## Three kinds of file

| kind | rule | files (about) |
|---|---|---|
| **Rust whole** | no Tracktion type in it; the rule is k7's own | `ProjectDiff`, `SendPlan.h`, `StrudelHost`, `PatternSchedule.h`, `SampleBanks.h`, `WarpMarkers.h`, `SlotFootswitch.h`, `Decode.cpp`, `RecordSource`, `Recorder.cpp`, `RecorderWriter.h`, `SessionRegistry.h`, `ScanProgress.h`, `Warnings`, `LoadGuard`'s file half, `CallbackWatchdog.h`, `HangWatch.h`, `ProcessMemory`, `SettingsDir` (3,600 lines) |
| **Rust core, C++ shell** | the Tracktion plugin class stays; its `process` calls a Rust function through the C ABI, per block, with no allocation | `DspGraph`, `Arpeggiator.h`, `NoteClock.h`, `NoteSteps.h`, `Biquad.h`, `QuickMasterPlugin`'s chain, `AccelerationLimiter.h`, `NaturalizeDither.h`, `MixerPlugin`, `MasterGainPlugin`, `MixBlend`'s arithmetic, `TurntableLoop.h`, `eurorack/VoiceAllocator.h`, `eurorack/Adsr.h`, `eurorack/RateBridge.cpp` (on rubato), `InputTuner`'s pitch (3,200 lines) |
| **C++** | Tracktion, JUCE or a third-party C++ library is the substance | `EngineHost*`, `EditBuilder`, `DocReader`, the devices, recording, rendering, plugin scan, editors and parameters, `capi/`, the third-party wrappers (12,000 lines) |

`DocReader` stays: the builder needs the whole document to build an `Edit`, whatever computed the diff.
`PathRoots` is looked at before it is ported: the server already checks every path a document names
(`apps/k7-daw-backend/packages/k7-runtime-server/docs/project.md`), and a second check that cannot disagree
is deleted rather than moved.

## The order

1. **The diff** (below): the richest rule, and the one the text model rests on.
2. **`DspGraph` and the arpeggiator's trio** (below): the first Rust cores behind a C++ shell. The `song` crate
   already decodes `dsp.k7x`, so the graph's model and its run end in one language, and the shell's shape is
   then reused for every other core.
3. **Strudel, the recorder and the files**: independent of each other, built side by side.

A step lands only when the engine's suites and the bed pass with the C++ copy deleted, never with both
copies live.

## Step 1 — the diff in Rust

| choice | why |
|---|---|
| the server keeps each session's baseline (the last document the engine applied) and computes the changes; `apply` takes the document and its change list | the server already holds the typed, validated document; the engine reading a diff instead of computing one keeps `apply` as it is |
| the baseline is adopted only when `apply` returns 1, and `reset` and `release_slot` clear it on both sides | two copies of the baseline that disagree make every later diff wrong, silently |
| `needsFullRebuild` and `describe` move with the diff; the engine reads the verdict from the list | the rule that a change cannot be applied in place belongs with the change |
| the send plan is computed by the server and sent inside the document; the builder wires it and a level change finds its aux send by it | the builder, the diff and a level change must agree on one plan, and it is made once |
| the Rust diff runs as a shadow first: both diffs computed, the C++ one applied, a disagreement failing the tests; the C++ diff is deleted in the same branch once the corpus agrees | `ProjectDiff_test.cpp`'s cases were the specification, now `tests/all/diff_cases.rs` in the server, and a shadow shows a difference before it reaches a song |
| the change list is a Rust struct with its JSON shape, read on the C++ side like the document | one source for the shape, as `DocReader` already does for the document |

The cases the diff must keep are in `apps/k7-daw-backend/packages/k7-runtime-server/docs/diff.md`: identity by
constructor, reload in place, a duplicate key warned about, the master chain compared whole, sends planned
for the whole song, change order.

## Step 2 — the graph and the arpeggiator as Rust cores

`DspGraph` (with `NoteClock.h` and `NoteSteps.h`) and `Arpeggiator.h` become one crate, `k7-dsp`
(`apps/k7-daw-backend/packages/k7-dsp`); `GraphDspPlugin`, `MidiGraphPlugin` and `ArpeggiatorPlugin` stay
Tracktion plugins whose build, `prepare`, `reset` and `process` call it.

| choice | why |
|---|---|
| `k7-dsp` is a dependency of `k7-runtime-server` and reaches the engine through its static archive; its C ABI is a header of its own beside `capi/` | the engine links one Rust archive on every platform (`k7-runtime-server/docs/link.md`); a second archive would carry a second Rust standard library |
| the graph JSON is parsed and the graph built in Rust, on the message thread, into an opaque handle; the plugin asks the handle for its parameters | the parse is the part that refuses a bad description, and it belongs with the graph it builds |
| `process` takes channel pointers, a frame range and the parameter values; it never allocates, locks or panics across the border | the audio thread; a panic unwinding into C++ is undefined behaviour, so every entry catches it and outputs silence |
| MIDI crosses as a plain array of note events and controller messages; what the core does not read passes through in order, untouched, in the C++ shell | `MidiMessageArray` is Tracktion's, and the core needs notes and their times, nothing else |
| `NoteEvent` stays a plain C struct in the shared header | `PatternSchedule.h` produces the same events until step 3 moves it |
| the Rust core is held to the C++ one by a shadow before the cut: every graph the shipped modules decode to (`dsp_vectors.json`), rendered by both over the same input, agreeing within a tolerance on audio and exactly on MIDI | C++ on arm64 contracts multiplies and adds into FMA and Rust does not, so audio is equal within rounding and never bit for bit |
| `Biquad.h` stays for `MixerPlugin` and `QuickMasterPlugin`; the crate has its own | those two move later, with the rest of the shell kind |
| no new crate dependency without the user's yes; a test's counting allocator proves `process` never allocates | the repo's rule on libraries, and a claim about the audio thread is tested, not asserted |
