# scaffold.ts — extended notes

The two **timeline archetypes** behind `POST /project/create` (the file service scaffolds at the
workspace root, `createProjectIn`). Lives in `@studio/song` because the bundled sample video the
`video` archetype copies is a `@studio/song` asset.

## Born as chain files

Chain files are the main layout ([chainFiles.md](chainFiles.md)), so `scaffold` and both `live`
scaffolds write chain files directly, from fixed texts in the Rust crate (`scaffold_files.rs`,
`scaffold_live.rs`) with the lane and node ids marked `<idN>`. The ids are minted in a fixed order
that the goldens hold: a scaffold that reorders them changes every project it makes.

A chain file is written from data, so it carries no comments: a note belongs in the lane's own
`tracks/` file, in `project.k7x` or in a `surfaces/` file.

Two shapes stay graphs:

- **`mix`**, whose desk is drawn by `assemblies/` and driven through a surface's `mapping:`, both
  of which name nodes by a name a chain project does not keep.
- **the bench** (`@banc`), a `live` rig that `benchChain.ts` splices a library chain into between
  nodes it names (`IN`, `fader`): it asks `scaffoldLive` for `"graph"`.

## The three archetypes, and why they are named after surfaces

`PROJECT_SHAPES` is `["arrangement", "mix", "video"]`, and each name is the **surface the project
opens on**:

| archetype | surfaces | written by |
|---|---|---|
| `arrangement` | `timeline` | `projectFiles` |
| `mix` | `turntables` | `setProjectFiles` ([setProject.md](setProject.md)) |
| `video` | `timeline` + `viewport` | `videoProjectFiles` |

That is the whole of what is being chosen. Every one of them is an `.k7` folder opened by the same
k7 out of the same loader, so "what kind of project is this" has no answers left to arbitrate —
what differs is the screen it declares ([surfaces.md](surfaces.md)).

A scaffolded project is minimal, valid, and immediately playable: one MIDI track (a rising
C-major scale) through Surge XT to OUT, plus a live Strudel pattern, each lane with
its family's channel strip and two shared reverbs the lanes send to (below). Every file
carries its mandatory params, so the project loads and plays as-is and doubles as a worked
example to edit.

## Surge XT on a patch per lane

The melody and the pad play the library's Surge XT, each on a factory patch of its family: a lead
(*Classic Lead 1*) and a warm pad (*MKS-70 Warm Pad*).

| choice | why |
|---|---|
| the library's module, `@k7-core/instruments/synth/surge-xt`, and no module written into the workspace | a workspace's own `_modules` is the musician's and is never overwritten, so a module written there once would keep whatever an older k7 put in it |
| a patch per lane, named by `base(...)` on the node | the two lanes play different roles, and a patch is the whole sound: its routing and wavetables are no parameter |
| Surge XT rather than Tracktion's 4OSC | 4OSC is a bare subtractive synth that aliases in the highs; Surge is built into the engine, so every machine has it |

## Two shared reverbs: a plate and a hall the lanes send to

Both timeline archetypes carry a `plate` bus and a `hall` bus (`chains/plate.k7x`, `chains/hall.k7x`),
each one node of `@k7-core/audio/reverb`, all wet (`@mix` 1, the default), and the melody and the pad
send to them at a level rather than carrying a reverb of their own.

| choice | why |
|---|---|
| sends into two shared buses, not an insert per lane | lanes in one space sit together; a reverb per lane is a space per lane, and the mix that comes out of it sounds sequenced |
| a short bright plate (0.6 s) for presence and a long dark hall (1.7 s) for depth | the two returns a mix engineer opens first; one reverb has to choose between them |
| each return cuts its own low end (Low Cut 200 Hz on the plate, 150 Hz on the hall) | low frequencies in a reverb make mud; the cut is Dragonfly's own filter, so the high-pass costs no node |
| the Dragonfly settings sit in the node's `engines:` map under the engine they belong to | a workspace pinned to a `k7-core` older than 15 has no Dragonfly engine: the module then plays its default reverb with none of these settings, and the project still opens and plays |
| the melody sends to both (0.25, 0.2), the pad to the hall (0.35), the kit to neither | a lead wants presence and depth, a pad depth alone; a kit's dry hits are what keep the groove tight |

`verbs/tests/scaffold_buses.rs` compiles a fresh project against the repository's `k7-core`, then
against a library without Dragonfly, and pins what each bus plays.

## A channel strip per lane, from its family

Each lane of a timeline archetype carries its family's strip from k7-core's `chains/strips/`: the
melody the `lead` strip, the pad the `pad` strip, the kit the `drums` strip. The modules are
written out in the lane's chain file, after the instrument, as `track strip` would copy them
(`apps/k7-daw-wasm/verbs/docs/verbs/verbs.md`).

| choice | why |
|---|---|
| EQ, then compressor, then a console channel where the family wants colour | cleaning before the compressor keeps it from reacting to the boom it would otherwise hold down; the drive goes last so it shapes the levelled signal |
| the parametric EQ's shelves and bells, no high-pass module | every value reads in Hz and dB, where the high-pass engines take a 0 to 1 knob that names no frequency |
| the compressor's makeup is the node's `output_volume`, not its `Output gain` | the engine's stage owns a module's levels, and the compile refuses a param that would double them |
| the strips are copies of the library's files, pinned equal by a test | a new project plays with the library's settings, and a library that retunes a strip leaves the existing projects as they were |
| the kit's chain says `to([chain("MIX")])` | it plays exactly as a chain with no `to`; said outright, the destination reads in the file like the other lanes' |

`verbs/tests/scaffold_strips.rs` pins each lane's strip against the library file and what the
engine is sent.

## `video` is `arrangement` plus picture, by construction

`videoProjectFiles` spreads `projectFiles` and adds four things: a `surfaces/viewport.k7x`, a
clip, a picture lane `nodes/main.k7x` (`@meta/picture-track`), and the bundled
`clips/sample.mp4` — plus the header line `viewport:` and the stamp `format(3)`, which live inside
`project.k7x` rather than in a file of their own and are therefore the one entry re-derived instead
of shared. The stamp is there because a picture lane is a format an older k7 cannot read.

Built by **adding** rather than by restating, so the graph, the synth and the settings cannot
drift between the two. `scaffold.test.ts` pins that entry for entry: the day someone rewrites a
line in one map instead of both, the failure names the file rather than showing up as a project
that only misbehaves once opened.

The sample video is **copied**, not referenced where the package sits: a project pointing into the
installed `@studio/song` would stop opening the day the package moved, and a song is a folder you
commit.

### Why an arrangement gets none of it

Not because picture is optional-and-off, but because `loadVideoProject` **requires** a viewport.
A header carrying one is a promise that something composites into it; writing it everywhere would
put a frame around nothing in every project with no shot to place, and the letterboxing would only
be discovered at the export. So an `arrangement` is not a `video` project with its picture deleted
— it never declared a frame, and the loader says so out loud.

## There is no `live` archetype

A fourth archetype for the signal path with the arrangement taken out — a rig, the chains graph
and no surface at all — is an entry whose whole description is "none of them", which is not a
choice anybody makes on purpose once the archetypes are named after their surfaces.

**And there is no MODE either.** `project_type: live` is a root key saying a folder has no
arrangement. Nothing writes or reads it: what a project draws is what its `surfaces/` folder
says, and a second declaration free to disagree with that is worse than none. The schema still
ACCEPTS the key so every set and bench on disk keeps opening — see `projectSchema.ts`, the only
place it is mentioned.

A bare rig is therefore not a kind of project, just a folder that declares no surfaces. You get
one by starting from a mix and throwing the desk away.

## `mix` is excluded from the type, not defaulted away

`TimelineShape` is `Exclude<ProjectShape, "mix">`, so `scaffold(dir, name, "mix")` does not
compile: it would otherwise write a song into a folder whose whole point is that it has no
arrangement. `scaffoldSet.ts` answers for that one, and `projectLifecycle.ts` is where the three
are dispatched. The default is `arrangement`, which is what a bare `scaffold(dir, name)` means.

## The picture's outputs are SPLICED, not restated

`videoGraph` runs `addVideoRun` (videoOutputs.ts) over the arrangement's graph — the same splice
the open path makes on a project that arrives without the run — so the archetype and the repair
cannot write the line two different ways. Restated, it is the shape `MIX: [ OUT ]` has: one line
spelled once per scaffold and once more in a migration script, free to drift. The explanatory `#`
note above it is scaffold.ts's job: the splice writes a line, not a reason.

It throws if the base graph ever loses its `modules:` map. That cannot happen from outside — the
text is a few lines up in the same file — and a `video` project silently scaffolded without a
frame's way out is worse than a failed scaffold.

## `curves/` exists from the start, and empty

Every other entity folder appears as a side effect of scaffolding a file into it, but a new song
has no curve to write — and a folder that isn't there is one the editor can't offer and `curve new`
has to invent. Git tracks files, not directories, so keeping it costs a file: `curves/.gitignore`,
which deliberately ignores NOTHING. A pattern in it would hide the curves themselves. Unconditional:
every song gets curves.

## The arrangement is a surface a song ASKS for

The timeline is a surface ([surfaces.md](surfaces.md)), so a folder that draws one says so in
`surfaces/timeline.k7x` — the way a set says it wants a desk. It is scaffolded because a new song
is a song: the alternative was a first screen with no lanes on it and nothing to explain why. The
`video` archetype's `surfaces/viewport.k7x` is declared the same way, since a song's picture and a
song's sound are one folder and this archetype gets a lane of each — otherwise picture is a feature
you could only discover by reading about it.

## Nothing points at the shared folders

A project sees the workspace's own `_modules` and the account's library repository because of
WHERE they are (sharedFolders.ts). Writing those lists into `project.k7x` would write down facts
the loader already knows, and leave a project wrong the day one of them moves.

## Why the files are hand-authored

Every file here is authored by hand rather than serialised from an object, because the COMMENTS
are the point — in the files the conversion moves rather than generates (above): a new project is the one worked example a reader gets, and the explanation has to
sit next to the field it explains. (Those `#`-prefixed lines inside the template strings are the
SCAFFOLDED FILES' own comments — they ship to the user's disk verbatim and are not TypeScript
comments; they're deliberately left in full.)
