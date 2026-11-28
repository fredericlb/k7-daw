# k7x — the language

The text format of a workspace's files, `.k7x`. It reads like a Strudel pattern and holds exactly
what a workspace file holds: maps with string keys, lists, strings, numbers, booleans and null. The grammar is
`src/parse.rs`; this page is why it is shaped the way it is.

## What is not k7x

| files | why they stay |
|---|---|
| `.strudel` | code the engine runs; k7x borrows its look precisely so these need not change |
| `.glsl` | code, in the language its compiler reads |
| `.json` | amp-model weights, written by tools |
| `.md` | prose |
| `env.yaml`, `commands.yaml`, a machine's `preferences.yaml` | the repository's and the machine's configuration, read by name, never edited as a workspace file |

The engine receives a compiled `ProjectDoc`: no C++ or Kotlin reads a workspace file.

```js
// nodes/synth-pad.k7x
extends("@workspace/instruments/synth")
params({
  "Filter Freq": 40, // darker than the lead…
  Level: -12,
})
automations([])
```

## Parsed, never evaluated

A k7x file looks like code and is data. Nothing runs it: no `eval`, no QuickJS, no sandbox. Three
things force that, and each would break the day a file could compute:

- **The UI writes these files.** A knob drag sets one literal at one key path and leaves every other
  byte alone (`src/edit/document.rs`). A value that comes out of an expression has no literal to set.
- **The history replays edits as values at key paths** (`apps/k7-daw-backend/packages/k7-sync/src/k7x/`). An
  expression has no path to replay into.
- **The server reads files other accounts wrote** — libraries, shares. Reading data is safe;
  running it is not.

What computes stays where it already is: a `.strudel` pattern, which the engine evaluates
(`apps/k7-daw-engine/k7-runtime/docs/patternPlugin.md`). k7x borrows Strudel's look, not its semantics.

## A call is an entry, a chain is a map

| written | reads as |
|---|---|
| `key(v)` | the entry `key: v` |
| `a(1).b(2)` | the map `{ a: 1, b: 2 }` |
| `key()` | `key: true` — a flag, the way Strudel writes `.rev()` |
| `key(a, b)` | `key: [a, b]` — several arguments are a list |
| `{ a: 1 }` | the same map as `a(1)`, for keys that are not words |
| a file | a map: each statement contributes its entries |

A chain continues across lines when the next line starts with `.`, as in Strudel. Statements need no
separator; `;` is accepted. A key is a word (`[A-Za-z_$][A-Za-z0-9_$-]*`, dashes included, because
node names have them) or a quoted string (`"Filter Freq"(40)`, `"pad#midi": […]`). Reserved words are
ordinary keys: `extends(…)` is in almost every module file.

Two spellings of one map is deliberate. A chain reads like a pattern where the keys are a fixed
vocabulary — a step, a note, a placement. An object reads better where the keys are names the
project chose — params, graph modules, widgets. Both are the same data, so a writer keeps whichever
the file already uses.

## Strings

`"…"` and `'…'` take JSON's escapes plus `\'`. A backtick string is raw and may span lines; only
`` \` `` and `\\` are escapes, and `${…}` is literal text, because nothing interpolates.

## Short forms

The language itself has none. A kind of file may: a sequence may write its notes as mini-notation,
a graph its segments as runs — read by that kind's reader into the same data
(`apps/k7-daw-wasm/song-schema/docs/sugar.md`). They are an authoring aid, not a second way to store data.

## Comments

`//` and `/* */`. They are trivia to the reader and untouched by every edit: a
comment is its author's, and no writer drops or moves it.

## Why a hand-written parser, and not acorn

acorn parses JavaScript, and k7x is not JavaScript: `extends("…")` is a syntax error there, and
acorn would accept everything k7x must refuse (identifiers, arithmetic, functions), leaving a second
pass to reject it. The grammar is small enough that a parser of its own is shorter than that
second pass, records exactly the spans the edits need, and reports errors in k7x's terms (line,
column, and "quote a string, or call it as foo(…)" for a bare word).

## The canonical layout

What `src/edit/print.rs` writes when it writes a whole value (a new file, a new entry, a replaced value):

- the root is one statement per entry, one per line;
- a map that is a list item is a chain — `t(0).d(1).k(60)` — and a map that is an entry's value is
  an object;
- a node fits on one line up to 100 columns, else breaks one child per line with trailing commas,
  and a broken chain puts each call on its own line behind a leading `.`;
- anything carrying a comment breaks, since `//` ends its line.

A writer may ask for a node on one line whatever its width (`inline`, on `stringify` and on every
write of the document), for data whose rows read best as rows. A file's **header** is the run of
`//` lines it starts with: `stringify` writes one and the document reads and replaces it, since a
file's own description is the one comment a writer, not its author, keeps up to date.

The layout is only for text written whole. An edit never reformats what it does not change, so what
its author wrote on one line stays on one line, whatever its width.

## The extension

`.k7x` and not `.k7`: `.k7` already ends a project's address (`/@local/band/winter.k7`), and a sweep
for one should not find the other.
