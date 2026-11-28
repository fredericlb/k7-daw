# The desk adapts to its room

The desk is a **pane** (`layout: split`, see
[apps/k7-daw-wasm/song/docs/surfaces.md](../../../../../k7-daw-wasm/song/docs/surfaces.md)). Its height is therefore not a
constant: half the column beside the graph, the whole window under `full`, a third of a phone in
landscape. `deskLayout.ts` answers "at this height, what do we draw", `deskRoom.ts` answers the
width, and `useDeskRoom.ts` measures both.

## The record goes first

At full height a deck stacks the **record**, the **waveform**, the **eight cue points** and the
**title**. That wants roughly 510 px of column, 352 of it for the record alone — so in a
half-height pane the record on its own fills what there is.

Things fall in the reverse order of what they are worth:

| | what happens | why |
|---|---|---|
| 1. the **record** | shrunk, then dropped below 176 px | it is the biggest and the least load-bearing: what it says — where you are, where the cues are, that it is turning — the waveform says too, **and it also says what is coming**. Below 176 px it is a coin: the label is unreadable, the cue rays merge, and the rotation stops showing. |
| 2. the **title** | dropped on the shortest columns | the record's label carries the same words; without a record, the label alone still does (below). |
| 3. the **cue points** | never dropped | eight fixed positions a hand learns are worth nothing if they are sometimes absent — the argument `CueButtons` already makes for drawing them on an empty deck. |
| 4. the **waveform** | never dropped, and it GROWS | it is what a deck is for. |

### The record's label survives the record

The record's label is the button that opens the song browser ([songBrowser.md](songBrowser.md)),
named `deck A` while the deck is empty and after the song once one is loaded. Dropping the record
must not drop that door: the title line is plain text and goes on the shortest columns, and a
drop from the set list needs a mouse. So without a record, its row keeps the label alone —
`DeckPick`, a button with the same name, in the record's place beside the stem block.

That is the desk a phone shows in landscape, and every height under the record's threshold: the
same control under the same name at every size, for a hand, a keyboard and a screen reader
alike — and for the functional suite, which finds the browser by that name.

The row costs `PICK` (32 px, 44 off a desk) of height, charged to the waveform — but only on a set that wires no
stem cut: a stem block is always taller than the button, and the button stands beside it for
nothing (`deskLayout.test`, "the song browser's door"). `recordRow` answers that row's height for
both the deck and the middle column, which restates it to keep the crossfader on the waveform's
line.

### And drawn even when empty

The waveform is **not** conditional on `load`, despite the argument that an empty band under an
empty deck is furniture. A desk whose controls appear and disappear with what is loaded is a desk
that moves under the hands: the band would push the cues and the title down the instant a song
arrives, and the place the eye learnt would not be there to be learnt. Empty says "nothing yet";
absent says "look elsewhere". It is also where "analysing the song…" and a failed analysis are
said ([waveform.md](waveform.md)) — two unreadable sentences on a band that does not exist.

Point 4 is the real content of "hide the decks": the waveform **takes the room the record gave
back**, up to 180 px. Without that the pane would be a short band and a lot of nothing, which is
worse than the record. The 180 ceiling is there because a waveform is read for its **shape** —
where the drop is, where the beats are — and past a point more amplitude says nothing new. The
rest of the room keeps the cues and the title where the hand expects them.

## The stem block, which costs nothing while there is a record

The four stem knobs are on the **same row as the vinyl**, to its left ([stems.md](stems.md)).
Under a mouse and two abreast that is free in height: `stemStripHeight` is at most 150 px at the widest step, when the smallest
record drawn is 176. The row is the size of the record and the budget is unchanged.

That is not a coincidence to leave sleeping: `deskLayout.test` checks
`stemStripHeight(s) <= VINYL_MIN` at every step of the scale. A knob drawn bigger here, or a
third row, would break the inequality — and break it silently, growing the row until the waveform
is pushed out of a column whose sum nobody rechecks.

When the record has gone (step 1 above) the block's only neighbour is the record's label. It
then takes a row of its own and the waveform pays for it — growing slightly less than the record
freed. That is
`deskLayout`'s second argument, and it exists because the answer depends on the SET: a desk that
wires no stem cut must not reserve room for a block it never draws — only for the label's row.

Where two knobs abreast would leave no room for a record the block is one column
(`stemColumns`), and off a desk its dials are 44 px targets: it may then be taller than the
record, and the row takes the taller of the two.

A third test adds the whole budget — waveform, cues, title, gaps, block — at every height a pane
can have, and requires the sum to fit in the column. It is the only check that catches an
arithmetic error here without looking at the screen.

## And the channel strip, which shrinks or loses its filter

A deck has **two** columns: the one above, and the **strip** — three EQ knobs, a rule, then the
filter (`ChannelStrip`). It wants **317 px** at full size, and a half-height pane on a 768 window
gives the row about **206**.

Its knobs are `justify-center` in a box with no `overflow`. Content taller than its box therefore
overflows **equally on both sides** — and the two things at the extremes are the top knob and
**the filter**. A strip that did not shrink would give that symptom: not a filter cut in half, a
filter *gone*, while the three EQ bands look fine.

Nothing is **removed** here, unlike the record: three bands and a filter is what a strip IS, and
a strip without treble is not a smaller strip. It shrinks in steps, because a knob is a drawn
object and interpolating between 36 and 32 would produce a 33 nobody chose:

Under a mouse:

| row | knob | filter | values |
|---|---|---|---|
| ≥ 317 | 36 | 44 | yes |
| ≥ 285 | 32 | 40 | yes |
| ≥ 203 | 28 | 34 | no |
| ≥ 169 | 24 | 28 | no |
| otherwise | 20 | 24 | no |

What goes first is the **values** under the knobs: the number is a comfort, the knob is the
control. That line of text is what pays for the filter staying on screen — and what makes the
trade acceptable is that the knob carries an **arc** from noon to the pointer whose length is the
setting ([eq.md](eq.md)). The quantity stays readable without the number, and the arc costs no
height.

`stripHeight` writes the arithmetic out and a test walks it from 0 to 900 px: at every height,
either the strip fits or it is already the smallest. The `justify-center` without `overflow` is
correct **only** because of that guarantee.

Off a desk (the `desk:` variant not matching) a dial and its label are one target of 44 px at
least, so the ladder's steps are taller there and `stripHeight` counts it.

## Measured, not handed down

`MixView` observes the desk's width and the scrolling box the decks sit in, with a
`ResizeObserver`. A hidden pane measures nothing, so the last size stays.

Measured rather than given a `compact` boolean by k7, because k7 does not know those numbers
either: they depend on the window, the log pane, the error cards at the top of the desk, and
whether there is a timeline. A flag would be k7 guessing.

`deskLayout` is **total**: 0 (before the first measurement), a negative, or a fractional pixel
all answer with a drawable layout. The first frame therefore draws a readable desk and the second
the right one, with no `NaN` reaching a style attribute.

## The width decides what faces what

`deskRoom.ts` answers the width's half, from the desk's measured width and whether a finger may be
on it:

| the desk is | it draws | why |
|---|---|---|
| wide enough for two decks and the mixer (`TWO_DECKS_MIN`) | the two decks facing each other | the layout a set is mixed on |
| narrower | the crossfader, then tabs: deck A, deck B, the mixer | two decks squeezed side by side lie over each other's knobs |
| narrower than `STACK_UNDER` | the same tabs, no record, a short waveform, and a deck's tempo, stems and strip in a row under its keys | three columns do not fit a phone held upright, and a column that scrolls keeps its controls near |

A tab's panel stays mounted while hidden, and reads itself out of sight so its meters and record
rest ([hosting.md](hosting.md)). The foot bar draws the shown deck's pill alone.

Inside a deck the cue row is eight keys or two rows of four, the loop row eleven, six or four
abreast, and the stem block two knobs abreast or one: each as many as the centre column holds at
the target a hand needs. Nothing shrinks below its target; a column taller than its box
**scrolls**, under two fingers, as every editing surface does.

## Every target is 44 px off a desk

The kit's `desk:` variant (a mouse on a large window) is what may be small. `useComfy` asks the
same media query, which `deskRoom.ts` spells once as `DESK_QUERY`, so the arithmetic and the
classes cannot disagree about which desk is drawn.

## The slack falls ABOVE the waveform, not below

The record is **capped** at 352 px. A column taller than what `deskLayout` draws therefore has
slack, and there is a lot of it as soon as the desk goes full screen:

| column height | drawn | slack |
|---|---|---|
| a pane, half of a 1080 | 470 | **0** |
| a pane on a big screen | 548 | 152 |
| full screen on a 1080 | 548 | **452** |
| full screen on a 1440 | 548 | **812** |

`DeckSide` puts `mt-auto` on the **waveform + cues + loop + title** block: everything you TOUCH
is anchored to the bottom of the column, and the slack goes above. Stacked from the top instead,
the slack falls after the title, floating the waveform, the cues and the loop towards the middle
of the screen and away from the edge a hand looks for.

The record does not stay stuck at the top of that slack either: the row carrying it is `flex-1`
rather than `shrink-0`, so it takes everything the bottom block leaves, and its own
`items-center` puts the record in the **middle** of that room. The stem knobs are in the same
row, to its left ([stems.md](stems.md)), and follow without asking. No `min-h-0` on it: a row
able to shrink under the record it carries would make it overflow, and `deskLayout` has just
computed that it fits.

The inequality that assumes is held by a test (`deskLayout.test`, "the slack a tall desk has"):
the column never draws **more** than its height — or the block would be pushed out of the bottom
— and draws strictly **less** full screen, or the anchoring would be pointless.

### The middle column follows, and the crossfader lands on the waveform

The desk has three columns, and two of them are anchored at the bottom. The third has to follow,
or the full-screen slack falls under the crossfader while the decks have it above.

What the crossfader mixes is the two bands, so its place is the **waveform's**. It is therefore
drawn in a box of exactly the waveform's height, followed — **with no gap** — by a row of height
`underWave(layout)`. The middle block is then the same height as a deck's block, and both
anchored to the same foot land on the same line:

| height | record | waveform | top of the band |
|---|---|---|---|
| 470 (pane) | 274 | 80 | 286 — crossfader 286 |
| 700 | 352 | 80 | 516 — crossfader 516 |
| 1000 (full screen) | 352 | 80 | 816 — crossfader 816 |
| 1360 | 352 | 80 | 1176 — crossfader 1176 |

`underWave` lives in `deskLayout.ts` with the rows it adds: a copy in the view would be
a copy that goes stale silently. `deskLayout.test` ("where the crossfader lands") holds the
equality at every height, title drawn or not — it is all that guarantees the alignment, since
`MixerColumn` computes no number of its own.

#### Its width is the mixer column's

The crossfader stays inside its column, which is wide enough for it (`MIXER_WIDTH`). Reaching
over the neighbouring strips would put it across knobs on every column short enough for a strip to
come down to the waveform's line.
