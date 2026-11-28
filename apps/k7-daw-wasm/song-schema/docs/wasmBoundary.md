# The browser's Rust: crates, the C ABI, the generated types

The Rust and WASM port (`docs/rust-wasm-port-plan.md`) replaces the TypeScript the browser and the
backend share by one Rust source. This page fixes how that Rust is cut into crates, how the browser
calls it, and how its types reach TypeScript. The curve arithmetic and the timecode are the first
code on it; every later piece (the compiler, the verbs) follows the same rules.

Paths below are relative to the package named in the row: `@studio/k7-wasm` is `apps/k7-daw-frontend/packages/k7-wasm`,
the song-schema crate is `apps/k7-daw-wasm/song-schema`.

## The crates

| choice | why |
|---|---|
| a library crate per domain package, in that package's `rust/`, named after it: `song-schema` in `apps/k7-daw-wasm/song-schema` | the Rust sits beside the TypeScript it replaces and the docs it is described in; the name says which package's vocabulary it is |
| a library crate is `rlib` only and holds no FFI: no `extern "C"`, no `#[unsafe(no_mangle)]`, no `thread_local!` buffers, no `serde_json` | the backend links the same crate natively; a C ABI inside it would be a second API to keep and a symbol clash the day two crates export one |
| ONE browser facade, `@studio/k7-wasm`, crate `k7-wasm` in its `rust/`, `cdylib` + `rlib` | a page loads one module, one memory and one allocator; a module per crate would ship serde and the allocator once per crate |
| the facade re-exports nothing as Rust: it holds the ABI, the operations' dispatch, the handle table and the error type | the types belong to the library crates, where the native backend reads them too |
| the dispatch (`apps/k7-daw-wasm/k7-wasm/src/ops/mod.rs`) is plain Rust, `Session::call(bytes, out) -> Result<(), WasmError>`, and `apps/k7-daw-wasm/k7-wasm/src/abi.rs` is the only file with `extern "C"` | a host with no WebAssembly (NodeMobile) can install the same dispatch natively |
| the dispatch is split by family: each family (`ops/curve.rs`, `ops/timecode.rs`, `ops/song.rs`…) declares its own request enum and `dispatch`, and `ops/mod.rs` routes on the op's prefix | builders adding ops to different families never edit the same enum; a new family is one file and one match arm |
| the crates share one Cargo workspace and one `Cargo.lock` (`apps/k7-daw-wasm/Cargo.toml`, `docs/rust-builds.md`) | the module is built from one resolution, the one its crates' tests run against; `lint:locks` holds the lock to its manifests |
| `apps/k7-daw-backend/packages/waveform` is linked with no feature | the page takes its arithmetic, and a decoder or an encoder would double the module for nothing it calls |
| the module imports nothing from its host: a call reads only what its request carries, and a writer it carries is text in, text out | the page edits the open buffer and autosave writes it; a writer that must read other files is a verb behind the backend (`docs/verbs-port.md`) |
| one module carries `song-schema`, the `song` crate's decoders and views (built without its `disk` feature) and `k7x`; `song-edit` and `verbs` are linked only by the `verbs` feature, which no page builds | a second module would ship serde and the allocator twice; its size and mount delay are measured in `docs/rust-song-twins-plan.md` |

## The C ABI

Every export is `extern "C"` and named `k7_*`. JSON text crosses it, UTF-8 in and UTF-8 out, except
for the hot calls, whose answers are numbers.

| export | does |
|---|---|
| `k7_input(len: usize) -> *mut u8` | resizes the input buffer to `len` bytes and returns it |
| `k7_call(len: usize) -> u32` | runs the request in the first `len` bytes of the input; `0` OK (the answer's JSON), `1` ERROR (a `WasmError`'s JSON) |
| `k7_output_ptr() -> *const u8`, `k7_output_len() -> usize` | where the last answer is |
| `k7_curve_playhead(handle: u32, beat: f64) -> u32` | `0` OK (x, y in the scalars), `2` NONE (an envelope, a negative beat), `3` UNKNOWN_HANDLE |
| `k7_scalars_ptr() -> *const f64` | a fixed `[f64; 4]`, the numeric answer of a hot call |
| `k7_round_beat(beats: f64) -> f64` | a beat rounded to six decimals, for the note grid's keys and a drag's every move |

| choice | why |
|---|---|
| a request is `{"op": "<family>.<verb>", "args": {…}}`, read for its op, then decoded whole by the family's serde enum, adjacently tagged (`tag = "op"`, `content = "args"`) | the family owns its arguments' decoding, and ts-rs gives TypeScript each family's request type, so a wrong argument is a compile error in TS |
| an answer is the operation's value itself; an error is `{"code", "message"}` with the status saying which | no `{ok}` wrapper to unwrap on every call; the status costs nothing |
| error codes: `bad_request` (the JSON does not decode, an unknown op, an argument out of range), `bad_timecode`, `bad_curve` (a spec with a non-finite number), `unknown_handle`, plus `panic` and `unavailable` raised by the TS side | each is something a caller does differently: a `bad_timecode` message is the parser's own sentence, since the curve editor shows it |
| Rust owns every buffer; JS never frees, never allocates in the module's memory, and never holds a pointer across a call | one owner, no leak by a forgotten free; the buffers are reused and keep their capacity |
| **any call may grow the memory, which detaches every view of `memory.buffer`**: a view is made after the last call that may allocate (`k7_input` included) and dropped before the next call | a view made before a growth reads zeros or throws, and it reads right on every small test, so the bug shows only on a big request |
| a `Float64Array` view is allowed for a fixed-size numeric answer of a call made every frame (the playhead), and for a bulk numeric array whose JSON would dominate (the editor's outline, `apps/k7-daw-wasm/k7x/docs/outline.md`; later a bake's breakpoints), and then it is copied (`.slice()`) or read before any other call | anything structured goes as JSON: `JSON.parse` builds JS values faster than any binding (`apps/k7-daw-wasm/k7x/docs/rust.md`); the per-frame call has no structure to build |
| no NaN or infinity in an answer: inputs that would make one are clamped or refused | serde_json writes a non-finite `f64` as `null`, which TypeScript then reads as a number |
| a panic is a bug: `panic = "abort"` traps the instance, and the TS side throws it away, makes a new one and raises `panic` | the instance's `RefCell`s may be mid-borrow; nothing in it can be trusted after a trap. Non-test code denies `clippy::unwrap_used`, `expect_used` and `panic` |
| a page fetches the module as an asset Vite hashes (`new URL("./k7Wasm.wasm", import.meta.url)`) and compiles it with `instantiateStreaming` while it downloads, falling back to the whole body when the server's type refuses streaming; node reads the same file from disk and compiles it at once | a module of several megabytes as base64 in a JS chunk is a third larger and is parsed as JavaScript before it compiles; the hash lets the service worker precache it and a browser keep it |
| `wasmReady()` resolves when the module is ready and k7's frontend mounts after it settles; every call after is sync, and one made before throws `unavailable` | React reads a value during render; nothing has a TypeScript fallback to answer meanwhile |
| serde_json is built with `float_roundtrip` | its default float parser can land one ulp off, and a saw or a square sits on a knife edge at each cycle: one ulp in a frequency flips a sample from the top of the wave to the bottom |
| no wasm-bindgen, no tsify | the repo's two modules already cross a plain C ABI with JSON, a dependency-free loader, and no JS glue to generate or version |

## The generated TypeScript

| choice | why |
|---|---|
| ts-rs derives the TS type of every value that crosses: requests, answers, errors, and the specs they carry | the frontend's types cannot drift from what the Rust decodes |
| the derive is behind a `ts` feature of each crate; the facade's `bindings` binary (`required-features = ["ts"]`) exports them all into `apps/k7-daw-frontend/packages/k7-wasm/src/types/`, one file per type, plus an `index.ts` | the native backend never compiles ts-rs; one binary is the only writer, so nothing else needs to know the folder |
| TypeScript imports them from `@studio/k7-wasm/types` and nowhere else | one door; a deep import fails by the package's `exports` |
| the WebAssembly ships checked in as `apps/k7-daw-frontend/packages/k7-wasm/src/k7Wasm.wasm`, and `k7Wasm.generated.ts` beside it carries `SOURCES`, the hash of every Rust source it was built from, `TYPES`, the hash of the types folder, the op wrappers and the constants as written, and `BYTES`, the module's size | a page's build and node's tests read it with no cargo on the machine; the backend reads `SOURCES` as the compiler's version |
| the module has a size budget (`apps/k7-daw-frontend/packages/k7-wasm/scripts/budget.mjs`): its build, its test and `lint:generated` refuse a module past it | every first load downloads the module, and the service worker's precache refuses a file over 16 MiB |
| the values the page reads from the crates (the timecode's pattern, the module-type tables…) are written by the same `bindings` binary into `src/consts.generated.ts`, imported from `@studio/k7-wasm/consts` | ts-rs emits types, not values; one source per table, and no TypeScript writes Rust |
| the checked-in module is built on one machine and is not byte-identical across platforms (the WSL and Windows builds differ by a few KB) | only the sources are hashed, so any platform's build satisfies the test, and a rebuild before a release is not required |
| a vitest fails when the sources no longer hash to `SOURCES` or the types folder to `TYPES`, and when a `path` dependency of the facade is missing from the hashed crates | a Rust change without a rebuild, or a hand edit of a generated file, cannot land; the test hashes files and needs no cargo |
| the wrapper of a JSON op is written by the same binary into `apps/k7-daw-frontend/packages/k7-wasm/src/ops/<module>.ts`, from a table in `apps/k7-daw-wasm/k7-wasm/src/bin/bindings/facades/` naming the wrapper, its op, its args struct and its answer; `src/<module>.ts`, the file `@studio/k7-wasm/<sub>` points at, re-exports it | the wrapper's parameters are the args struct's fields in their order, read off ts-rs, so a field added or renamed in Rust changes the signature callers compile against |
| a table, not an attribute on each op | an attribute needs a proc-macro crate the binary can read, and no dependency is added for it; the table sits with the one writer of the generated files |
| the op name is checked against the family's request enum (`type Op = XRequest["op"]` in each generated file) | a renamed op fails the type check instead of answering `bad_request` at run time |
| the answer's type is spelled in the table as TypeScript | the dispatch writes values the table cannot name without a second registry beside each `dispatch`; a misspelt type is not imported, so it fails the type check |
| a trailing `Option` field is an optional parameter, an array parameter is `ReadonlyArray` | a caller that left an argument out or held a readonly list compiles as it did against the hand-written wrapper |
| a wrapper stays by hand when it reshapes: an index mapped back onto the caller's rows, one field of the answer picked, a `Set`, a `Date` or bytes turned into JSON, a default other than "left out", a memo; and so do the reads, the chains and graph ops, and the k7x tree | those halves are the page's (`docs/rust-first.md`); the reads and the chains read the page's objects through lenient Rust structs that have no ts-rs type, and the page types them loosely on purpose |
| `npm run build:wasm -w @studio/k7-wasm` is the one command that writes all of it, then formats the types folder with biome and checks the wrappers with `biome check --write` | the generated files pass `npm run lint` as written |
| a Rust spec type keeps the JSON shape of its TypeScript twin in `@studio/graph-model`, and a type test holds the twin assignable to the generated type | call sites pass the value they already have; which of the two becomes the source of truth is decided when the compiler moves |

## The curve API

A curve as the file holds it (`CurveSpec`, times as timecodes) is resolved once, against a time
signature, into a `Curve`: beats parsed, points sorted, span computed. Every answer is computed from
the resolved curve.

| op or export | args → answer | called |
|---|---|---|
| `curve.preview` | `{spec, num, den, n?, playhead?}` → `CurvePreview` | per draft change by the curve editor (`@studio/k7-wasm/draft`): one call where it made three |
| `curve.open` | `{spec, num, den, n?}` → `{handle, preview}` | once per spec by the graph's curve card (`apps/k7-daw-frontend/packages/ui-chains-react/src/widgets/Spark.tsx`) |
| `k7_curve_playhead` | `handle, beat` → x, y or none | every frame, every card, while the song plays |
| `curve.close` | `{handle}` → `null` | when the card unmounts or its spec changes |
| `timecode.parse` | `{tc, num, den, position}` → beats | by the page through `@studio/k7-wasm/timecode` (`parsePosition`, `parseDuration`), one call per label or gesture |
| `timecode.format` | `{beats, num, den, position}` → timecode | idem (`beatsToPosition`, `beatsToDuration`) |

`CurvePreview` is `{span: {beats, solid}, solid: XY[], faded: XY[], beats: BeatLine[], playhead: XY | null}`.

| choice | why |
|---|---|
| times cross as the file writes them, and the crate parses them | the timecode is ported into the same crate, so there is no second parser to keep in agreement inside the browser's path |
| sorted points are an invariant of the type: `Points` has a private `Vec`, built only by a stable sort by beat, and lookups use `partition_point` | no caller can hand an unsorted list to a function that assumes one, and a sample is a binary search instead of a scan |
| the caller's own point order is untouched | the editor's circles index the draft's points as written |
| a handle is a slot in a table of 256 curves with a generation, the least recently used one evicted when full; `unknown_handle` makes the TS `CurveHandle` reopen from the spec it kept and retry once | closing is an economy, never a correctness rule: a missed close, a React double mount or a trap that reset the instance all heal on the next call |
| no `previewSpan` / `previewParts` / `previewBeats` / `previewPlayhead` shims with the old signatures | each would resolve the curve again for one piece of an answer that leaves in one call |
| `n` defaults to 160 and is refused above 4096; a curve's `num` and `den` are integers of at least 1, a timecode's are any numbers | the default is the editor's resolution; the bounds keep an answer finite and small; a timecode is read on the meter the project states, as the page always did |
| a timecode too large to be a finite beat count is `bad_timecode` wherever it is met, in a curve's point or duration as in `timecode.parse` | one code for one cause: the editor shows the same message whichever call found it |
| `timecode.format` clamps a beat before the start to the start and refuses only a time beyond 9e15 ticks | the TypeScript answers `1:1` for a negative beat; a time no float counts exactly has no spelling |
| a picture's beat lines are at most four per sample (counting at least 160), thinned to a whole number of bars past that | a span of millions of beats (a tiny frequency, a huge duration) would otherwise allocate past what a wasm32 memory holds and trap |
| a non-positive frequency is drawn as a frequency of 1 | where the TypeScript drew infinity; the sweep below leaves it out |
| the compiler samples its curves in Rust (`apps/k7-daw-wasm/song/src/curves/bake.rs`), the editor's preview through the wasm module | the compiler samples point by point, which a call per sample would make slower |
| the curve vocabulary (`LFO_SHAPES`, `CURVE_CUTS`, `ADSR_DEFAULT_LEVEL`) is a generated constant, printed from `apps/k7-daw-wasm/song-schema/src/curve.rs` | ts-rs emits types, not values; a Rust test holds each listed word equal to its enum's spelling |
| a panel's text is judged as a `ui.k7x` (`validatePanel`), and an inline `ui(…)` block is cut to the keys a panel has and judged the same way | the grid must not offer a widget the file would be refused for, and one reader answers both |
| the rack-bind spellings (`@rack:BD`, `@rack+`, `@rack+<note>`) are three string rules in `@studio/k7-wasm/rack-binds` over the generated `RACK_BIND` and `RACK_ADD_BIND` | a bind is read per widget per frame, which a call per widget would cost more than the rule |
| a placement id's start (`schema.placement_start_of`) is a number or none, never a hex or `Infinity` | Rust parses what a file writes: decimal numbers |
