# Audit — the services and the engine

Everything that links a surface to `apps/k7-daw-engine/k7-runtime`: the engine packages of the page
(`engine-protocol`, `engine-browser`), the front's registry and relay (`apps/k7-daw-backend/docs/engine.md`)
and the supervisor (`apps/k7-daw-backend/packages/k7-supervisor`). This page stops at the socket: the threads,
the audio callback and the cost of loading a project are
[apps/k7-daw-engine/k7-runtime/docs/audit-stabilite.md](../apps/k7-daw-engine/k7-runtime/docs/audit-stabilite.md).
The trust model is pairing (`apps/k7-daw-backend/packages/k7-runtime-server/docs/pairing.md`) and the engine
token (`apps/k7-daw-backend/docs/engine/token.md`).

## What holds, and must not be undone

- **`engineAccess(base, json)`** is the one discovery path every surface uses: it removes a class of bug, the
  `base` passed twice and the unguarded list that spins forever.
- **`apps/k7-daw-frontend/packages/project-shell`** does not depend on `engine-browser`: it declares
  `GateEngine { fileBase; token }` structurally. This is the pattern to reproduce.
- **What breaks in this area is the life of a socket** (opening, closing, reopening, queueing, replay), never
  the pure policy; a new rule here is tested on that life
  (`apps/k7-daw-frontend/packages/engine-browser/docs/reliability.md`).

## Open

- **One predicate for "reachable".** `apps/k7-daw-frontend/src/components/EngineGate.tsx` tests `wsUrl`,
  `fileBase` and the token by hand where `isReachable()` says the same.
- **Dead or unshown state.** The `ambiguous` flag of an engine choice has no reader, and the stream player's
  measurements (jitter, drift, dropped frames) are exposed by no screen
  (`apps/k7-daw-frontend/packages/engine-browser/docs/streaming.md`).
