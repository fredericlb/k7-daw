# Architecture — what each directory and package of the repo is

The reference map of the repo: read it before working in an area you do not know yet, or before
touching packaging and deployment. The root `AGENTS.md` keeps a one-line map and the rules every
task needs. A path written `docs/…` beside a package or an app means that zone's own `docs/`, as
everywhere in this repo ([lints.md](lints.md), which also holds the repo's own checks).

## The apps and the engine

`k7-daw` holds the music/stage apps. Every app runs on the musician's device: k7 has no hosted
origin, so the audio side is one machine, the device's own, which is why this overview lives in the root `docs/` and not inside any one app. Two processes run on the
musician's machine — `apps/k7-daw-engine/k7-runtime` and `apps/k7-daw-backend/packages/k7-supervisor` — either on their own, as the
command-line engine (`k7-supervisor --config <file>`), or inside an app: the desktop app (`apps/k7-daw-desktop`), through the k7 backend it runs, or the phone (`apps/k7-daw-android`, `apps/k7-daw-ios`).:

| dir | language | what it is |
|---|---|---|
| `apps/k7-daw-engine/k7-runtime` | C++ | The audio engine. Receives a compiled `ProjectDoc` over WebSocket, diffs it, plays audio, pushes transport and meter state back. **Never parses song files.** |
| `apps/k7-daw-backend/packages/k7-supervisor` | Rust | The engine machine's **supervisor**: starts, adopts and watches the engine, keeps it listed at the studios it is connected to, holds the tunnel its own backend reaches the machine through, and runs the work the backend asks of the machine — a stem cut, a set list brought down, a file for the player (`docs/supervisor.md`). |
| `apps/k7-daw-engine/scripts` | Node | The scripts that build the engine and the supervisor and package what ships: the command-line engine's archive, and the desktop app's release files around the same binaries (`apps/k7-daw-engine/scripts/docs/buildEngine.md`). |
| `apps/k7-daw-android` | Kotlin (Gradle) | The engine on a PHONE: the same engine as a library the app loads, since JUCE's Android audio reaches Java, and the same supervisor as a program it runs, driven over stdio as k7's backend drives it under the desktop app. STANDALONE like the desktop app: it also runs k7's Rust front, bundled, so a phone opens its own studio. Foreground only (`apps/k7-daw-engine/k7-runtime/docs/android.md`). |
| `apps/k7-daw-ios` | Swift (Xcode) | The same on an IPHONE, part for part with what iOS forbids answered: no app may run a program or start a process, so the engine is a framework and the supervisor a library of the front's, run on threads of the app, k7's Rust front runs in the same process. The shell page and the page scripts are Android's own. Staged by `scripts/stage.mjs` before Xcode builds it (`apps/k7-daw-engine/k7-runtime/docs/ios.md`). |
| `apps/k7-daw-frontend` | TypeScript | The text-first DAW's page, and the only app that opens a project: React/Vite, with the Rust front of `apps/k7-daw-backend` that answers the session, the account's preferences, the file service, the engine registry and the built page; one process. Owns the timeline; shares the chains view. **Modules and chains are authored here**, against a project where the plugin a module names is actually LOADED, and written into a library folder of the device — a library is a plain folder, seeded from the `k7-core/` the app bundles and changed by an app update (`apps/k7-daw-wasm/song/docs/sharedFolders.md`). A project is created from one of five **archetypes**: three named after the surface they open on — `arrangement` (a timeline), `mix` (two decks and a crossfade — `apps/k7-daw-wasm/song/docs/setProject.md`), `video` (a timeline and a viewport) — and the two `live` ones, named after what they ARE: a rig you play THROUGH, with nothing arranged and no lane of any kind — an input, a fader, the master run, and in `live-video` a webcam feeding RENDER plus the one viewport a picture cannot do without (`apps/k7-daw-wasm/song/docs/liveProject.md`) — and a song holds **sound and picture** alike: video lanes on the same timeline, whose ruler reads bars or seconds, and a `viewport` surface that composites them (`docs/picture.md`). What it draws beyond its panes, it draws because the project DECLARED it, in `surfaces/` (`docs/surfaces.md`). It opens the account's **playlists** as well — `_playlists/` at the workspace root, listing audio files of the workspace, a record each (`apps/k7-daw-frontend/docs/playlists.md`). A `turntables` surface NAMES one, and that is what the DJ desk's browser lists and what the machine pre-fetches before a gig. Beside those, `_references/` — the finished mixes you listen AGAINST, uploaded there and played by the BROWSER so a reference sounds over a live rig or a running arrangement without going near the engine (`apps/k7-daw-frontend/docs/references.md`). It owns the level above a project too: its **home page** — the ORIGIN with no project in the address — lists the device's workspaces, the projects inside them and the libraries (`apps/k7-daw-frontend/docs/projects.md`) — and its command bar and account menu reach the same pages (`apps/k7-daw-frontend/docs/commandBar.md`). It runs on the device only, opened at the loopback address of its own front (the desktop app's `127.0.0.1:18789`) or in the app's own view; `k7.rocks/docs` serves its documentation alone (`apps/k7-daw-frontend/docs/docsSite.md`), and a project is addressed `/@local/<workspace>/<project>` — a folder on the machine that holds it, with `@banc` (the bench, a live rig seeded with a library chain) the only other openable address — plus `/surfaces`, the home's page of the surfaces other devices on the network have open, and `/@lan/<engine>/<workspace>/<project>/@external/<surface>`, one of them opened here (`apps/k7-daw-frontend/docs/external.md`, `apps/k7-daw-backend/docs/lan.md`). Opened ON one WORKSPACE otherwise, by an address rather than a picker — see `apps/k7-daw-frontend/packages/project-shell/docs/launch.md`. A workspace is one folder holding SEVERAL projects: the editor's tree is the whole of it and a ▶ on a project row is what hands that one to the engine (`apps/k7-daw-backend/docs/file-projects.md`). It is a git repository only once connected: a folder on the device that git moves between devices (`apps/k7-daw-backend/docs/files/git.md`), whose history between two commits is the capture's own log (`apps/k7-daw-backend/docs/files/history.md`). |
| `apps/k7-daw-backend` | Rust | k7's backend (`apps/k7-daw-backend/docs/front.md`): `k7-front` listens on the device's loopback port and answers the session (the install's token, `apps/k7-daw-backend/docs/sessions.md`), the preferences, AI organize, the file hub and file service over the device's workspaces (`apps/k7-daw-backend/docs/files.md`), the engine registry and tunnel (`apps/k7-daw-backend/docs/engine.md`; a remote engine is not an app feature, its code stays for a second-device rework, `docs/inventaire.md`) and the built page. `k7_front::embedded` runs it inside a host's process: the desktop app links it, the phones reach it through `k7-embed`'s C library (`apps/k7-daw-backend/docs/embed.md`). Its other crates are under `packages/`: `k7-mediatek` is the media core (decode, analysis, sidecars, transcodes, the picture's copies), `k7-js` reproduces the JavaScript number formats a file holds (`apps/k7-daw-backend/docs/parity.md`), `k7-runtime-server` is the engine's WebSocket server over the C++ host's C ABI (`apps/k7-daw-backend/packages/k7-runtime-server/docs/abi.md`), `waveform` is the audio measure, decoders and encoders. |
| `apps/k7-daw-wasm` | Rust | One Cargo workspace (`docs/rust-builds.md`), of which the backend's `waveform` is a member too: the crates that build for the browser as WebAssembly, behind one module, `k7-wasm` (`song`, `song-schema`, `song-edit`, `k7x`, `verbs`, `chains`, `gesture`, `eyes`, `turntables`, `git-rules`, and `put-on`, a harness). The backend links some of them by path; the page reaches them through the module, and a crate keeps its pages and data in its own `docs/`, `meta/` and `samples/`. |
| `apps/k7-daw-desktop` | Rust (Tauri) | **K7 DAW, k7 on a Windows, Linux or macOS computer**: a Tauri app with one window that runs k7's Rust front in its own process, on `http://127.0.0.1:18789` (the port in `apps/k7-daw-backend/standalone.json`, the table the phone uses too). The front answers the account's files itself and runs the machine's supervisor over stdio, on `~/.k7` and 8765, the same engine the command-line one would be (`apps/k7-daw-backend/docs/local.md`). Its window shows k7 at that address, and the desktop app's "Open in Browser" opens the same page in the person's browser; everything it needs is on the machine, so it works offline. Built locally on each OS (a `.dmg` on a Mac), and downloaded from the GitHub release page, with no updater of its own (`apps/k7-daw-desktop/docs/app.md`). The engine is the machine's own. |
## The shared packages

`apps/k7-daw-frontend/packages/` is **k7-daw's shared tier**. All are `@studio/*` and are consumed
as **raw TypeScript source**: no build step, imported through `package.json`
`exports` subpaths, so a bare deep import fails on purpose.

| group | packages |
|---|---|
| the Rust side | `k7-wasm` (the browser's one WebAssembly module, a hashed asset the page awaits before it mounts: Rust behind a C ABI carrying JSON, its generated types, wrappers and constants, reached as `@studio/k7-wasm/*`, `apps/k7-daw-wasm/song-schema/docs/wasmBoundary.md`) |
| the engine | `engine-protocol` (the wire, mirrored in C++ and Rust), `engine-browser` (browser + React store; its `access` subpath is the ONE way the page reaches an engine: routes, probe, policy, lease), `song-strudel` (the Strudel side of a pattern lane, bundled into the engine and tested here under Node; `apps/k7-daw-engine/k7-runtime/docs/patternPlugin.md`) |
| the views | `project-shell` (what the app needs BEFORE it can draw: the launch parameters, the file API's transport, the address and workspace resolution, the gate), `ui-chains` + `ui-chains-react` (the chains graph), `ui-editor` (k7x and note grids, and the autosave every text pane runs on), `ui-eyes` (WebGL video: the `viewport` surface), `ui-timeline` (wheel zoom, middle-drag pan, ticks and lane geometry), `ui-waveform`, `ui-module-builder` (the panel builder; the panel's rules and AI organize's check are the `song` crate's), `ui-mini-player` (the transport bar of the reference tracks), `recorder` (a take's format, its live value, the metronome, a WebM's duration) |
| the types | `web-protocol` (the shapes of the backend's routes), `graph-model` (split out so drawing a graph drags nothing in), `http-client` (a call to the backend: a refusal's sentence and status, a time budget, an upload's progress) |
| the sdk | `k7-sdk` (the `K7Plugin` contract and the installers), `k7-plugins` (the builtin plugins, the DJ desk in `src/turntables/` and the viewport in `src/video/`) |
| the app kit | `ui` (the design-system components and the one icon set), `i18n` (the Paraglide wrapper and its Vite plugin), `vite-config` (the shared Vite preset), `tsconfig` (the TypeScript bases) |

Every package is private to this tree: k7 is the only consumer, and nothing is published by version.

## Production

**The apps run on devices.** k7 is K7 DAW (Windows, Linux, macOS), the Android app, and the iOS app: each carries its own front, file service, engine registry and engine, and moves workspaces by git (and iCloud keys on Apple devices). There is no hosted app, no account on a server and no server to pair with.

**`k7.rocks` is a static site.** GitHub Pages serves the front page and the documentation at `k7.rocks/docs`, built from this repository by `.github/workflows/pages.yml`; no server runs. Mobile apps come from the stores, desktop builds from the GitHub release page, and no app updates itself (`docs/site.md`). `docs/versioning.md` is the page on versions.

## The repo-wide pages in `docs/`

Notes for the whole repo — CI, deployment, the dev session — are in `docs/`:
[dev.md](dev.md) (what `npm run dev` starts), [versioning.md](versioning.md) (the
build stamp), [site.md](site.md) (the static site `k7.rocks`), [forgejo-server.md](forgejo-server.md) (a self-hosted Forgejo for k7 workspaces, kit in `deploy/forgejo/`),
[release.md](release.md) (the CI that remains; no job releases anything), [rust-first.md](rust-first.md) and
[rust-builds.md](rust-builds.md) (where logic goes, and how Rust builds),
and the plan and recipe pages: [platter-plan.md](platter-plan.md) (the DJ deck's
playback: a stretcher inside the platter),
[platter-node-plan.md](platter-node-plan.md) (the platter declared in the project),
[key-detection-plan.md](key-detection-plan.md) (the desk detects no key: what a chromagram
would cost and the ground truth it lacks),
[library-versions-plan.md](library-versions-plan.md), [module-builder-plan.md](module-builder-plan.md),
[project-sync-plan.md](project-sync-plan.md) (git moves projects, iCloud keys and the workspace list),
[dsp-literal-plan.md](dsp-literal-plan.md) (a module's DSP graph as k7x data),
[engine-rust-plan.md](engine-rust-plan.md) (the engine's C++ shrunk to Tracktion's border) and
[rename-test-plan.md](rename-test-plan.md), the METHOD for renaming an app, a service or a protocol prefix:
the order of the phases, and the rule that every check carries its failure signature.
[inventaire.md](inventaire.md) is the standing inventory of dead and duplicated code —
read it before deleting anything that merely *looks* unused. Its TOOL is
`npm run lint:dead` (knip), non-blocking, over every workspace — a script or asset only a build or a runtime loads is declared an entry in `knip.json`.
[audit-moteur.md](audit-moteur.md) is what links a surface to `apps/k7-daw-engine/k7-runtime` and what is still
open there. Read it before touching the registry, the relay or a gate.

## `k7-core/`

`k7-core/` is a plain folder of this repository: the `@k7-core` modules library, the SEED every app bundles and copies a library folder from. It is here so
a module and the code it relies on change together, in one commit. It is a PUBLISHED version: its
`library.k7x` says which, and **a change to its content raises that `version`** in the same commit —
a version already installed is never rewritten, so an unchanged number reaches no machine
(`docs/library-versions-plan.md`). Its binaries (IRs, amp models,
presets) are ordinary tracked files; a path in it stays short, since a Windows checkout refuses one
past 260 characters.
