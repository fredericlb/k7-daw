# Inventory of dead, duplicated and built-ahead code

What the repo contains and nothing reaches. Every entry carries enough to decide: *who calls it* is
the question, not *does it work*.

> **Read §0 before deleting anything.** Several perfectly live modules are invisible to an `import`
> sweep. The trap recurs at every survey.

`npm run lint:dead` (knip, `knip.json`) does passes 1, 2 and 4 below in thirty seconds. It is
**non-blocking** — a calibration is read, not suffered — and its exception list is §0 translated
into configuration. What it does not see: the C++ (`biome.json` excludes it too) and everything §0
describes — knip believes what it is told.

> **A rising count can measure a `package.json` that lies less.** A symbol published in an `exports`
> map is invisible to knip, which takes it as consumed from outside; the same symbol turned internal
> becomes a plainly visible "unused export". Shrinking a published surface therefore moves findings
> out of the shadow and into the list. The count never reads alone: it reads against the `exports`
> maps of the same day.

## How this survey is made

Four passes, all reproducible:

1. **Published surface** — every subpath of every package's `exports` map, against the specifiers
   that actually appear in the source.
2. **Reachability** — a walk of the import graph from the real entry points: everything outside
   `apps/k7-daw-frontend/packages/`, files reached from another package by a published specifier, the `bin`/`main`, the
   declared `entry` globs, and the tests.
3. **Config** — dependencies imported without being declared, missing scripts, environment variables
   read without being documented.
4. **Symbols** — every `export`ed name, against every identifier appearing in the other files. A name
   nothing else pronounces, not even its own file, has no possible caller left. Deliberately crude: a
   homonym saves a dead symbol, never the reverse, so the list is a floor.

**Two SURVEY traps**, about the page rather than the code:

- **A file rename stales a path without staling the finding.** An entry can be wrong twice: the
  symbol has moved file, and it has been resurrected meanwhile. Check both, separately.
- **A corrected finding does not withdraw itself.** A commit updating the prose *around* an entry
  without revisiting the entry leaves an indictment of a repo that has moved. Replaying the passes
  is the only defence.

**Three method traps:**

- **Extensions count.** An import written `from "./addresses.ts"` escapes a search on
  `"…/addresses"`, which then declares a live subpath dead.
- **A specifier does not span two lines.** Too permissive a regex catches the word `from` in prose
  and invents dozens of phantom dependencies.
- **A NUL byte makes a file INVISIBLE.** ripgrep classes any file containing one as binary and skips
  it without a word: the file stops existing for the whole reachability pass. The case arises as soon
  as a NUL is taken as a composite-key separator — the six-character escape gives the same string at
  runtime and stays visible to every tool. `npm run lint:bytes`
  (`scripts/check-source-bytes.mjs`) refuses it in CI, and only helps if it is RUN. The trap costs
  more than it looks: knip reads source the way ripgrep does, so a file carrying a NUL is invisible
  to the dead-code detector itself, which will return a perfectly false "nothing to report". **Run
  `lint:bytes` BEFORE `lint:dead`**, or the second lies about the first. (This page does not write
  the byte literally: copying it from source to describe it traps the page itself.)

---

## 0. Known false positives — do not re-kill

### Loaded by PATH, never imported

| what | how it lives |
|---|---|
| `apps/k7-daw-frontend/packages/ui-chains-react/src/DomChains.stories.tsx` | picked up by `.storybook/main.ts`'s glob. |

### A deep import bypasses the `exports` maps

`apps/k7-daw-engine/k7-runtime/scripts/render-once.ts` → `apps/k7-daw-engine/k7-runtime/scripts/lib/take-render/renderProject.ts`. The file looks
unreachable if you look only at `exports`.

---

## 1. Published surface with no external consumer

These subpaths have no importer by name outside their own package, which is a finding about the `exports` map,
not about the code: `ui-mini-player/dock`, `web-protocol/performance`, `ui-eyes/timeline`, `ui-editor/note-grid/notes`,
`engine-browser/compat` and `engine-browser/relook`. (`ui-eyes/renderPage` looks the same and is not: the picture
renderer builds it by name, `apps/k7-daw-backend/packages/k7-picture/page.mjs`.)

Shrinking a map deletes nothing: it documents the real surface.

## 2. Genuinely orphaned — nothing reaches it

`npm run lint:dead` is the list. Two things it cannot say:

| kept | where | note |
|---|---|---|
| types `LcdDraw`, `PanelVisible` | `apps/k7-daw-frontend/packages/ui-chains/src/lcdScreen.ts` | the contract a module's `widgets.js` is written against (`../apps/k7-daw-frontend/packages/ui-chains-react/docs/lcdScreen.md`): a `widgets.js` is plain JavaScript, so no file in the tree names them. |
| `put-on` | `apps/k7-daw-wasm/put-on/src/main.rs` | documented and run by hand (`../apps/k7-daw-frontend/packages/k7-plugins/docs/turntables/hosting.md`); it measures a SOUND, which no unit test does. |

Many symbols are pronounced only by their own test. That is the choice, taken everywhere here, of testing a
constant or a computation step rather than the single public function wrapping them.

## 3. Built ahead — not to be confused with an oversight

### Asking a plugin what it has

The full chain is alive: `App.tsx` (`onScanParams={api.scanPluginParams}`) → `api.ts`
(`GET /plugin-params`) → the front's `/plugin-params` route (`apps/k7-daw-backend/docs/file-engine-jobs.md`) → `listPluginParams` →
`list-plugin-params` → `pluginParamsOf` (`apps/k7-daw-engine/k7-runtime/engine/ParamDump.cpp`). What has no caller is
the **browser half** only: `listPluginParams` (`engine-browser/src/engineQueries.ts`) and
`onPluginParamList` (`engine-browser/src/engineEvents.ts`).

Two reasons to keep the whole. It is the **only** way to learn an installed plugin's parameters — a
plugin registers them in its constructor, and the scan cache carries none. And three real failures
are legible in it: the engine rebuilt a `te::Engine` per question and forty questions in a row killed
it (measured, twice); it asked a plugin for its list before the asynchronous load had built it; and an
empty list confuses "I cannot load this plugin" with "it loads and publishes none".

That last point stands on its own: **a plugin with no parameter is almost always a plugin refusing to
load** (`getLoadError` says so, if asked). Answering "this synth has no parameters" states a fact
about the plugin where it is a fact about the machine — a licence, an installation — and sends nobody
to the only place it is fixable.

A panel generator derived from a parameter list can only produce buttons and dropdowns — never a
fader, a `meter`, a file picker or a layout. What would relight the browser half: a module builder
offering the list of a VST's parameters to bind.

## 4. Duplication

### A MIDI note's name, twice

The same chromatic table and the same arithmetic (`((k%12)+12)%12`, `Math.floor(k/12)-1`):

| where | constant |
|---|---|
| `apps/k7-daw-frontend/packages/ui-editor/src/noteGrid/RollGrid.ts` | `NOTE_NAMES` |
| `apps/k7-daw-frontend/src/noteNames.ts` | `NAMES`, behind `noteName` |

`noteNames.ts` calls itself "one spelling of a MIDI key, for every view": true within the app, false in
`@studio/ui-editor`, which the app depends on and which has one of its own. Where the table goes is a decision,
not a cleanup.

### Structural copies an import cannot resolve

| what is doubled | why it stays |
|---|---|
| The `-100 dBFS` floor: `MIN_DB` (`waveform`'s `trim.rs`) and the front's true-peak answer (`routes/files/service/native/verb_host/render.rs`) | each is one literal in a different crate's rule |

### Cosmetic, but real

- **The `piano-16` glyph**, in `apps/k7-daw-frontend/src/trackIcons.tsx` and
  `apps/k7-daw-frontend/packages/ui-chains-react/src/moduleIcons.tsx`.
  (The rest of the glyph-table duplication is argued and accepted — see `moduleIcons.tsx`.)
- **The full-screen spinner**, one copy per gate:
  `apps/k7-daw-frontend/src/components/{AuthGate,EngineGate}.tsx` and
  `apps/k7-daw-frontend/packages/project-shell/src/GateScreens.tsx`. Short presentation blocks, no risk of silent drift.

## 5. Config

| finding | where |
|---|---|
| With no test file at all: `graph-model`. | — |
| Read in code, absent from `env.example.yaml`: `STUDIO_REGISTRY_URL`, `STUDIO_DEMOS`, `STUDIO_MODELS`, `STUDIO_WEB_PORT`, `STRUDEL_SAMPLES`, `DIRT_SAMPLES`, `STUDIO_ENGINE_TOKEN`, `STUDIO_SCRATCH`, `CHROME` (the last two in no page at all). | `env.example.yaml` |
| `apps/k7-daw-frontend/packages/web-protocol` takes only types from `@studio/engine-protocol` and `@studio/k7-wasm`, so it adds no runtime weight to what imports it. | `apps/k7-daw-frontend/packages/web-protocol` |

## 6. A deck has no effects chain

Mix is a desk: two records and a crossfader. A deck's effects chain has no place on it, and the
desk's only host (k7's `turntables` surface) draws no per-deck graph, so there is no component for
one: an option nothing can mount would cost code and a published subpath that lies about the
package's surface. See
[../apps/k7-daw-frontend/packages/k7-plugins/docs/turntables/mix.md](../apps/k7-daw-frontend/packages/k7-plugins/docs/turntables/mix.md).

One leftover name: `m9`, an application that does not exist, is a session id in the
`SessionRegistry_test.cpp` fixtures — any string would do there.

> **A test file does not die with its subject; its tests die one by one.** A test file named after
> a module regularly covers another one through a shared helper: a `describe` about one component
> can hold tests of `deckDoc` — `deck.ts`, very much alive — the module order (audible), the wire
> form of `plugin:`, the bypass. Deleting the file "because it tests dead code" would lose them
> silently. Those live in `deck.test.ts`, under "a deck's modules, in the document".

## 7. Kept for the engine registry's remote half

- **`weburi.add`, `weburi.pair` and `weburi.remove` in `apps/k7-daw-backend/packages/k7-supervisor`** stay: the
  command-line engine ships the supervisor unchanged, and no device app sends them.
- **`apps/k7-daw-frontend/src/camera/CameraMode.tsx` and the `camera mode` verb** stay, unlisted
  (`apps/k7-daw-wasm/verbs/src/ui/home.rs`): cameras return as an app feature.

## 8. Deferred reworks, and the code that waits for them

k7 runs on a device that holds one local account. What still carries the shape of a multi-account server is kept
whole, tested, and listed here so that its apparent deadness is explained.

| name | what stays | what removes it |
|---|---|---|
| **D2** the accounts | the account keyed file hub (`k7-hub`: a slug and a home per user), the `draft` version of a library pin and the overlays (`apps/k7-daw-wasm/song-edit/src/shared_folders.rs`) | a slice that makes the hub single-account and drops the library draft model |
| **D3** engine claims | the claim's `holder` strings and the displacement rules between holders (`routes/engine/registry.rs`, `k7-engine/src/registry/claims.rs`, `apps/k7-daw-backend/docs/engine/claim.md`), the `unowned` listing of an engine off this machine | the engine registry's rework with the remote engines, which is tier 4's |
| the app's **second-device rework** | the Surfaces tab and the LAN door (`apps/k7-daw-backend/docs/lan.md`, `apps/k7-daw-frontend/docs/external.md`), which are that rework's surface half; the unlisted camera mode, the engine tunnel hub, `weburi.add`/`pair`/`remove` in the supervisor, `engine.example.json`'s `registryUrls`, `STUDIO_REGISTRY_URL`, `k7-local`'s settings | the rework that makes a second device and a remote camera features of the app; the command-line engine ships unchanged until then |
