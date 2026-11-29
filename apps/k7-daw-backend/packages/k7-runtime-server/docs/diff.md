# diff — the ProjectDoc diff, computed here

The server keeps each session's baseline (the last document the engine applied), computes the changes
that turn it into the next one, and hands `apply` the document AND that list. The engine reads a
diff instead of computing one; it keeps applying it, and keeps its own copy of the document for the
lookups the apply makes. `src/diff/` holds the rules, `engine/DocReader.cpp` in k7-runtime reads the
list as it reads the document.

## Choices

| choice | why |
|---|---|
| the baseline is adopted only when `apply` answers 1 | a baseline the engine never applied makes every later diff wrong, silently |
| a baseline is trusted only under the engine's *epoch* for the session (`baseline_epoch`) | the engine forgets a session on its own (an abandoned project, a drop); two baselines that disagree cannot be told apart by their content |
| a `tracks` update is merged into the baseline here, then diffed like a document | the engine's own merge produced the same document; one diff, one baseline |
| the list is JSON from a Rust struct, with the verdict (`fullRebuild`), the warnings and the changes | one source for the shape, read by the engine like the document |
| a list that forces a rebuild carries no snapshots | the rebuild applies none of them, and a first song would otherwise travel three times |
| `text` is made once from the change | the page's log and the engine's reply hold the words the C++ diff wrote |
| the send plan is computed with the document and sent inside it as `sendPlan` | the builder, the diff and a level change agree on one plan, made once |
| a duplicate key is a warning in the list, said by the engine under the session's build | it stays a standing warning of the project, as a build's own are |

## The shadow

While the C++ diff still exists, the engine computes its own list beside this one and compares them
(`engine/DiffShadow.cpp`): a difference fails the apply in a debug build and in the engine's tests, and warns
in a release. `fixtures/diff_corpus.json`, written by `tests/all/diff_cases.rs`, is the corpus both diffs are held
to; the order of one plugin's params is the one thing the comparison leaves free, since the C++ map is unordered.

## What goes into a plugin's identity — what its CONSTRUCTOR builds

`plugin_key` is `id : type : name`, plus what the plugin builds when it is created and
cannot change afterwards. A different key is a replace: remove, then add. Leaving any of these out
produces an empty diff — the file says one thing and the engine plays another.

**Type and name.** A module keeps its stable id when its plugin definition changes, so a different
type *or* a different name — one VST3 swapped for another, both `"vst3"` — reads as a replace
rather than "the same plugin whose params drifted".

**A jsdsp module's GRAPH.** It is built in the constructor — the nodes made and the PARAMS DECLARED
from it. An edited module that reached the engine as "the same plugin" would keep running the old
graph under the old parameter names, and every value sent to a name the new one introduced would land nowhere, with nothing
reporting a fault. The key carries it as a DIGEST — length and 64-bit FNV-1a — because it is
rebuilt for every plugin on every apply, and a graph can be tens of KB; `must_replace` compares the
full text of any pair whose keys match, so a collision is a replace and never an unheard edit.

**A pattern lane's shape.** How a pattern picks and plays its events is fixed at construction (its
SOURCE is not: `PatternChanged`, in place).

## What a module LOADS is reloaded into the same instance

A module's preset, a NAM module's model and cabinet IR, a platter's record, a rack's sounds and a
module's second input are not identity. A different one is `PluginReloaded`: `loadPluginFiles` loads what moved into
the LIVE instance — the same helper the build uses, so the two cannot disagree — the document's text
params go back on top of a new preset as at insert, and `wireSidechain` re-aims the second input.
The instance survives, and with it its tails, its place in the chain and a platter's needle state.

A rack is reloaded slot by slot (`reloadRack`): a property set to its own value changes nothing, so an
untouched pad costs nothing, and Tracktion's sampler — patched at fetch time,
the engine's `engine/patches/tracktion.cmake` — decodes only the sounds no old one holds, moving the rest's audio
across under its lock. Unpatched, any change to one pad decodes every sample of the rack twice, the
second time holding the lock the audio thread takes. Measured on eight 90-second pads, remapping one
note: the message thread's longest stall goes from 181 ms to 1 ms, and the longest gap in the audio
stream from 30 ms to the 12 ms it shows idle; a rendered rack is sample-identical to the unpatched one.

A file going from SET to EMPTY is still a replace (`must_replace`): nothing unloads a preset, a model
or a record, and only a new instance is one without it.

A second input whose SOURCE track arrives in the same diff is reloaded too, though the module did not
change: the build wired it once, to a track that was not there.

## A duplicate key is warned about, not resolved

`index` keys a list by identity and keeps the first entry, dropping the rest. Left
unannounced, a duplicate id is invisible to every later diff: the engine's build iterates the *list*
and builds both, but nothing can update or remove the second one incrementally, and `trackById`
routes its changes to the first match instead. Same shape as a lane requesting a ring twice and
getting an empty one — a duplicate key taking a different, quiet path.

First-wins stays, because changing which one survives would change what plays. The warning, said by the engine under the
session's build, is what keeps it from being quiet.

## What re-inserts a clip

`clip_moved` lists every field applied **at insert time and nowhere else** — start, length, source,
offset, `sourceFrom`/`sourceTo`, the loop points, the warp (`clipPositionFor`, `applyClipLoop`,
`applyClipWarp`, the engine's `docs/warp.md`), and the notes.

A field missing from that list is a field you can edit while the engine is up and hear nothing
change. The MIDI notes are the case that bit: a clip's notes are written into the edit when the
clip is inserted, so without the notes in `clip_moved` the whole note vocabulary — add, remove,
velocity, move — reached the engine and did nothing.

`disabled` is on the list for the same reason, and its re-insert is the one that inserts nothing. A
disabled clip is placed and silent: the full build skips it (`EditBuilder`), so the incremental
path must too — `ClipAdded` builds no disabled clip, and `ClipMoved` removes the old one and puts
back only an enabled one. Left off either side, a muted clip played on: unseen as a change, or
rebuilt by the first edit that re-inserted it.

## The master chain is compared whole

`same_master_run` compares **in order**, unlike a track's plugin diff, which indexes by key: the
master list *is* a signal order, and swapping the compressor and the EQ changes the sound while
leaving both keys present. It compares identity, what each module loads and a pattern's source —
everything that decides WHICH instances sit on the bus, and where.

Another run is one `MasterChainChanged` and a **full rebuild**, which stops playback: placing a
module mid-list in the live Edit is not something the incremental path does, and changing the mix
bus's shape is a decision taken between passes. The SAME run with a knob or a bypass moved is
not: those are the per-plugin `PluginParamChanged` / `PluginEnabledChanged` a track emits, with an
empty `trackId`, applied in place — the master modules are in `pluginsById` like any other, and a
rebuild for a turned knob costs seconds and every tail. The song side is
`apps/k7-daw-wasm/song/docs/masterChain.md`.

## Sends are planned for the whole song at once

Buses are numbered per DESTINATION in document order, the first sender wires the return, and a
muted track that sends is a ROUTING — its output goes to its first destination instead of the mix
(`feeds_bus_only`, the engine's `docs/editBuilder.md`). `plan.rs` makes those decisions once, and the plan rides inside the document as `sendPlan`; the builder wires
from it, and the diff compares its **routing signature** — everything the plan decides except the
levels.

A different signature is `SendsRewired` and a full rebuild: a send added, removed, re-aimed or
enabled re-plans every bus. Muting or unmuting a track that sends is one too, since it turns a lane
into a routing and back. The same signature with a level moved is `SendLevelChanged`, applied in
place on the aux send the plan names — the fader-drag case, which a rebuild would stop the song for.

## What `needs_full_rebuild` deliberately leaves out

Adding a plugin, removing one, swapping one (remove + add, removals first) and changing a param
are all **absent** from the list, on purpose. A rebuild throws the Edit away and instantiates every
plugin again — **4026 ms of a 4169 ms apply on a 32-plugin song** — and it replaces the transport
with the Edit, so it also stops whatever is rolling. What the incremental paths cannot place
exactly, they hand back to a rebuild themselves; those cases and the measurements are in
the engine's `docs/engineHost.md`.

**Known gap:** `diff` walks the NEW params, so a *deleted* one emits nothing and the live plugin
keeps its value until the next full rebuild, except the engine's own stages, whose absence means neutral
(`@mix` back to 1, the two volumes to 0).

The cases that do force one:

- **A track REMOVED.** A lane is found by its INDEX (`trackById`), so a lane left standing under a
  document that got shorter puts every later track's clips, mute, input and meter one lane off.
  the engine's `docs/audit-stabilite.md` works the example through.
- **The same tracks in another ORDER, or a track INSERTED before a kept one.** Nothing else
  differs, so without a change of its own the diff is empty — and the baseline takes the new order,
  putting every later mute, input, arm and meter on its neighbour's lane. `TracksReordered` exists
  only to say so.
- **The sends REWIRED**, above.

A track ADDED at the end is not one. `EngineHost::apply` makes the new lanes before the loop, in
DOCUMENT order — the diff lists changes by id, and lanes made in that order would swap — takes the
hidden preview lane out of their way, meters them, and then resolves every lane through the NEW
document, which the rules above guarantee agrees with the old one on every kept track. A module
with a second input is placed in place for the same reason: every lane it can name exists by then.

## Changes arrive in CHAIN order

A track's plugin changes are emitted walking its plugin LIST, not the key index: an add is placed
after its predecessor, which must already be in, and two modules added together in key order —
`amp` before `synth` — would have the first find nothing to follow and hand the whole apply to a
rebuild. `plugins_in_chain_order` pins it.
