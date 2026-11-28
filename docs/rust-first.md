# Rust first: TypeScript draws

k7's logic lives in Rust; its TypeScript is the page that draws it.

## Choices

| choice | why |
|---|---|
| a calculation, a rule, a file format, a wire protocol or a gesture's arithmetic is written in a Rust crate, and the page reaches it through the WebAssembly module (`apps/k7-daw-wasm/k7-wasm`) or a backend route | one implementation serves the page today and a native interface later; a TypeScript twin of a Rust function is two copies that drift |
| a TypeScript type that mirrors a Rust struct is generated from it with ts-rs, derived in each crate and written by one bindings binary (`apps/k7-daw-wasm/song-schema/docs/wasmBoundary.md`, `apps/k7-daw-backend/docs/ts-types.md`) | the wire and the files have one source; a hand-written mirror is checked by nothing |
| TypeScript keeps what only a browser does: React components, the UI kit (`@studio/ui`), CodeMirror, WebGL, the browser's WebSocket, audio and MIDI APIs, and the state that says what is on screen, the shell's command registry included | those have no Rust side to share, and they are what a native interface would replace anyway |
| arithmetic that runs on every pointer move is a typed numeric wasm export (numbers in, numbers out), not a JSON op | the module's ABI is one JSON request per call, and a pointer move cannot afford it |
| per-frame animation (springs, glides, playhead clocks, meters, the compositor's per-layer lookups) stays in TypeScript; where a document drives it, Rust precomputes a table once per document | a wasm call per frame buys nothing, and a native interface brings its own clock |
| Rust returns message keys and parameters; TypeScript words them with paraglide | the words are the page's, the rule is Rust's |
| a module moving to Rust takes its TypeScript tests with it: their inputs and expected values become the Rust tests, and one wiring test per facade stays | the tests already say what each function returns, which is the cheapest proof the Rust answers the same |

## Logic still in TypeScript

| what | where |
|---|---|
| the module preview's and the module builder's own reading of a panel | `apps/k7-daw-frontend/packages/ui-chains/src/modulePreview.ts`, `apps/k7-daw-frontend/packages/ui-module-builder/src/moduleUi.ts` |
| hand-written types of routes that build their answers with `json!` (the user, the local app, the LAN hello, the sync history) | `apps/k7-daw-frontend/src/api.ts`, `apps/k7-daw-frontend/src/localApp.ts`, `apps/k7-daw-frontend/src/surfaces/lanApi.ts`, `apps/k7-daw-frontend/src/syncHistory.ts` |
| the rack-bind spellings, small string rules over generated constants | `@studio/k7-wasm/rack-binds` |
