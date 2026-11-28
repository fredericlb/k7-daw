# What a setting costs the engine

Measurements that decide where not to optimise. Re-measure before acting on either: the figures are
one machine's.

## The control path is not a bottleneck

On `eqA:eqA` (12 parameters) of a loaded engine, re-sending each current value so the whole path runs
without the sound moving, one setting costs between 0.2 and 0.9 µs of engine work, about 110,000 per
second; a probe queued behind 20,000 messages returns in 1.1 ms.

- Reading the code says the opposite: `pluginParams()` rebuilds the parameter vector, four
  `std::function`s per entry, and compares by `toStdString()`. **Do not optimise this path without
  re-measuring.**
- The cost of a gesture is the browser's: 20,000 messages are 8.4 µs each in `JSON.stringify` and
  `ws.send`, on the thread drawing the desk. That is what throttling a scratch saves.

Replay with `apps/k7-daw-engine/k7-runtime/scripts/param-cost.mjs` against an engine with a project loaded;
without one the `set` stops at the map miss and measures the control on both sides.

## The audio callback has headroom, gesture included

Tracktion measures every block, and the `audio-cost` verb answers it;
`apps/k7-daw-engine/k7-runtime/scripts/callback-cost.ts` drives a scratch and reads it either side. At 48 kHz:

| buffer (deadline) | state | mean | worst block |
|---|---|---|---|
| 512 (10.67 ms) | desk loaded, no gesture | 0.178 ms | 0.565 ms (5.3 %) |
| 512 | scratch at 2918 settings/s | 0.201 ms | 0.456 ms (4.3 %) |
| 256 (5.33 ms) | desk loaded, no gesture | 0.127 ms | 0.493 ms (9.3 %) |
| 256 | scratch at 2863 settings/s | 0.144 ms | 0.508 ms (9.5 %) |

Part of the callback is a fixed per-block cost that does not know the block size, so halving the buffer
roughly doubles the share of the deadline consumed.

The one request that reaches the driver is `list-audio-devices`, which calls `scanForDevices()` on every
type, ASIO included, about 50 ms per scan without making the callback late
(`apps/k7-daw-backend/packages/k7-supervisor/docs/supervisorPolicy.md`).

Before counting anything, check the desk is really loaded by the **track count** against what the project
compiles: the stand-in document (three tracks) has plugins and platters that answer too, and no EQ, filter
or fades.
