# A module's DSP written as k7x data

A module's DSP graph is a `dsp.k7x` beside its `module.k7x`: k7x data, parsed and never run, decoded by
the `song` crate (`apps/k7-daw-wasm/song/src/dsp_literal/`) into the graph JSON the engine reads, on every
compile. Nothing evaluates it, so nothing needs a sandbox. The type is `dsp`
(`apps/k7-daw-wasm/song/docs/graphModel.md`), and a `dsp.k7x` is one of a module folder's own files, never a
node. `apps/k7-daw-wasm/song/tests/all/dsp_vectors.json` freezes the graph each shipped module decodes to.

The modules are a few dozen lines each and compute nothing a literal cannot hold. A program is the wrong
tool for a description this small, and running one would cost a sandbox. DSP that wants loops, functions or
computation is a native plugin (VST3 or AU) the engine hosts; no expression is ever added to k7x.

## The vocabulary

```js
// k7-core/modules/audio/phaser/engines/classic/dsp.k7x
params({
  Depth: { min: 0, max: 10, default: 5 },
  Rate: { min: 0, max: 10, default: 0.4 },
  Feedback: { min: 0, max: 1, default: 0.7 },
})
wires("fb")
graph([
  input().as("dry"),
  amul(aadd(amul(lfo("triangle", "Rate"), 0.5), 0.5), "Depth").as("octaves"),
  aadd("dry", amul("fb", "Feedback")).as("x"),
  allpass("x", 100, "octaves").as("x").repeat(3),
  allpass("x", 100, "octaves").into("fb"),
  output(aadd("dry", "fb")),
])
```

| written | means | why this way |
|---|---|---|
| `params({ Name: { min, max, default, labels } })` | the params, in file order | an object, the form k7x already gives names the project chose; a spec may also be a chain, `min(0).max(1).default(0.5)` |
| `wires("fb")` or `wires("a", "b")` | names read before a node writes them | a feedback loop is the one place order is not enough: declaring the wire is what makes reading it ahead legal |
| `graph([ … ])` | the nodes, in order | the engine runs them in declared order, so order is meaning and the graph is a list, never a map |
| `todb("Resonance")`, `lerp(-60, -15, "Sensitivity")` | a node: one word of the table below, its inputs as arguments | a call is an entry in k7x (`language.md`), so a node is the map `{ todb: "Resonance" }` |
| a call as an argument, `todb(envelope("Attack", "Release"))` | the inner node, emitted first | no name is needed for a value read once |
| `.as("x")` | names the node | a name is a string, resolved against the params, the named nodes, the wires and `sr`, which share one namespace; a collision is refused |
| `"x"` as an input | the node, param or wire called `x`, declared ABOVE | data has no forward reference: a name further down is refused, which is also what refuses a cycle that no wire breaks |
| `.into("fb")` | this `allpass` or `delay` writes the wire `fb` | a wire has exactly one writer and must be written |
| `.repeat(n)` | the item, `n` times in series, rebinding its own `as` name | the one loop shape the modules hold; 1 to 64, and only the repeated node is named inside it |
| `"sr"` | the sample rate | a Nyquist limit needs it and no literal can say it |

Every word, and what it records:

| family | words | the JSON |
|---|---|---|
| control, once per block | `envelope`, `todb`, `fromdb`, `lerp`, `linmap`, `geolerp`, `clamp`, `select`, `add`, `sub`, `mul`, `glide` | `{ type, in, out }` |
| on the buffer | `biquad(mode, freq, q[, gainDb])`, `gain`, `mix` | `{ type, in[, mode] }`, no value to read |
| per sample | `input([port])`, `lfo(shape, rate[, spread])`, `allpass(x, hz[, octaves])`, `delay(x, time, maxMs)`, `amul`, `aadd`, `saturate(x[, drive])`, `output(x)` | the engine's `ain`, `alfo`, `aallpass`, `adelay`, `amul`, `aadd`, `atanh`, `aout`, each with its own key order |
| on the notes | `hold()`, `strike(step, gate)`, `pattern(mode, length, density, rotate)`, `accent(count, low, opposite, keep)`, `chance(p)`, `decay(d)`, `transpose(st)`, `velocity(scale)`, `channel(ch)` | `{ type, in }` on the one stream, which is implicit |

A nested call is the one form: there are no chain methods (`x.mul(…)`).

### The rules the graph is built by

| rule | why |
|---|---|
| a node's inputs are emitted left to right, depth first, then the node itself | it is the order a reader evaluates nested calls in, and the engine runs nodes in declared order |
| ids are `n0`, `n1`… in emission order; a sink, a note node and an `into` take none | only a node that returns a value is named |
| each family writes its keys in a fixed order: `{ type, out, in, k }` for `amul`, `{ type, k, out, shape }` for `lfo`, `{ type, in, k, out, maxMs }` for `delay` | the frozen vectors compare the JSON as bytes |
| a second wire goes in `in`, a scalar in `k`; a fixed delay time is `k`, a modulating one is in `in` | block and sample rates are tracked by the decoder, which refuses one used as the other |
| `input(0)` writes no `port`; `saturate(x)` writes `k: [1]` | the defaults |
| a param spec is written `name, min, max, default, labels`, whatever order the file has | every module writes that order; a k7x map keeps file order, a spec does not need it |
| numbers print as JavaScript prints them (`js_number`), two-space indents, one item per line, a trailing newline | the same bytes as the frozen vectors |

`apps/k7-daw-wasm/song/tests/all/dsp_literal.rs` holds every shipped `dsp.k7x` to its frozen vector, byte for byte.

### Computed values

What looks computed is already a node (`sub(1, "Mix")`, `todb(4)`), and a name made from parts is written
out. The decoder refuses an infinite literal, and a descending `geolerp`.

## What an author writes instead

| absent | instead |
|---|---|
| a `for` loop | `repeat` for stages in series; anything else is written out |
| a helper called twice | the module is the unit of reuse: a module extends another, or is copied |
| a computed value | a constant is written as its value, and arithmetic on a signal is a node |

The decoder checks rates, names and arity, and names the file, the line and the key path:
`graph[1].output[0].amul[0]: "dyr" names nothing`. Limits: 64 copies per `repeat`, 1,024 nodes, 64 nested calls.

## Still open

- The editor offers no completion for `dsp.k7x`: it has no file kind in the `song` crate's views.
- A legacy `jsdsp.json` is read and played, and never rebuilt (`apps/k7-daw-wasm/song/src/jsdsp/`); nothing
  converts one into a `dsp.k7x`.
