# A sequence's feel

`feel(...)` on a `sequences/` file plays its notes with swing, metric accents and a spread of timing
and velocity (`src/files/feel.rs` reads it, `src/clips/feel.rs` applies it inside the placement's
`sequence`). Notes written on the grid at one velocity are what makes a part sound sequenced; this is
what a player adds.

## The notes in the file stay as written

The feel changes the `ClipDoc` the engine is sent, never the file. The piano roll edits what was
written, a feel can be turned off by deleting one line, and the same sequence can be placed under
another feel later. Writing the result into the notes would be a separate command.

## The spread is seeded, not random

Every compile of the same files sends the same notes. Compiles are compared and diffed: a random
spread would make every compile a change, resend every clip and sound different on two devices
playing the same song.

The seed is the sequence's name and the note itself (its time and key), never its index: adding a note
leaves every other note where it was. Two placements of one sequence play the same spread, as a
copied loop does; two sequences with the same notes play different ones.

The draws are triangular (the sum of two uniforms): small offsets often, the bound rarely.

## A feel plays an unwritten velocity at 0.8

A note without `v` plays at full velocity, and stays so without a feel, so no existing song changes.
Under a feel it plays at 0.8 (`FEEL_DEFAULT_VEL`): at full there is no room above for an accent
or a spread, and a sampled instrument plays its hardest layer on every note. Velocities stay between
0.05 and 1, so a spread never silences a note.

## Swing, accents and the window

- Swing moves only a note on the second step of a pair of the grid (an eighth or a sixteenth), within
  a tenth of a step; a note off the grid is left where it is. Accents are read off the position
  written, before the swing moves it.
- The downbeat of a bar gains the accent, the other beats keep their level, the eighths between lose
  half of it and the sixteenths all of it. The beat is the time signature's, so 6/8 accents in eighths.
- The window and its loop are computed from the notes as written, so a swing cannot add a bar. A note
  inside the window is never pushed before its start, where the loop would drop it.
- The clip loops in the engine, so every pass plays the same spread.

## The format level

`feel` is a key an older build refuses, so it needs format level 6: the file service stamps it
when a sequence with a feel is written, and at a project's open
([formatLevel.md](../../song-schema/docs/formatLevel.md)).
