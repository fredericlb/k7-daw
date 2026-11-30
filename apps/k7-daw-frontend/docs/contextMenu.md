# The right-click ring

A right-click on a thing opens a ring of eight sectors round the click. A group sector opens a
second ring beyond the first, so a menu is one or two levels deep and never three. The slots are
curated by hand in `apps/k7-daw-wasm/verbs/src/ui/radial/radials.json`; this page is the reason
for its shape. The lane gutter's badge keeps a plain list (`nodeMenu.ts`): its rows are project
data rather than a thing's commands.

## Two rules the ring inherits

**Every entry IS a command line.** The ring adds no vocabulary: each slot is text you could have
typed, the arguments it fills are the command's own, and a gesture learned in the ring is a gesture
you can type next time. The file names a verb and an icon; the line, the confirm and the sentence
are the catalogue's.

**A slot is filled from what the click can answer.** The clicked thing is a context; Rust derives
the rows that context offers from the catalogue, and a slot takes the row of its verb. A slot whose
row does not apply here is left blank, never dropped: a track picked alone has no "group these
lanes" row, a note outside a rectangle has no rectangle verbs, a loop row exists only where a loop
mode applies. A blank slot is drawn as a blank, inert sector so the layout never shifts, and a
group whose children are all blank is blank itself.

## Eight positions, and why a ring

A ring reaches any slot in one move of the pointer in the same direction every time, so a gesture
becomes memory of a direction. Eight is what a thumb separates on a touch screen at 44 px a sector:
fewer wastes the second level, more makes neighbours unreadable. Slots run clockwise from the top.

Two levels is the most a ring can carry: the second ring shows on a mouse by hovering a group and
on touch by tapping it, and the first ring stays in place under it.

## The fixed four

Every first-level ring carries the same four entries at the same places: **delete** at the top,
**paste** beside it to the upper right, **prompt** on the left and **copy** at the upper left. They
are fixed so that they are learned once, for every thing in the app, and so that the curated
slots never fight them for a place. The rule lives in Rust (`FIXED_AT`), not in the file: the file
repeats it, and a test fails when the two disagree.

- **Prompt** writes the command bar with the clicked thing's command word and a space (`track `,
  `node `, `event `), never complete: it is the way from a ring to the full vocabulary.
- **Delete** is the thing's own removal, taken from the rows the context offers by a per-context
  verb. A thing with no removal dims the entry and the hub says so.
- **Copy and paste** are shell actions, not commands: they act on the caret and the selection,
  which no command line carries. They work only where K7 can do them today: copy on a placement
  and a note; paste on a lane position, a placement and a note. Everywhere else they are dimmed
  with a reason in the hub, so a ring never promises what the editor cannot do. A second device
  has no clipboard, so there they are dimmed too.

## A lane has two menus

The gutter and the lane body are two things. A right-click on the **gutter** is the track: its
name, its copy, its grouping, its automation. A right-click in the **lane body where no clip is**
is a **position** on that lane: it carries the timecode of the click, snapped to the cell the caret
press uses, so the commands that take a place (move events, consolidate, add a marker or a task,
loop, insert or remove time, an empty sequence) arrive with it. A clip keeps its own menu.

## What the hub says

The hub is the middle of the ring and only reads out: the lit entry's curated label, else the
catalogue's sentence, else the row's name; a dimmed entry reads its reason; with nothing lit it
reads what the ring is on. Sentences are long, so they are never printed inside a sector, where
only an icon fits. The sentence also goes to the status line while the ring is open.

## Keys and dismissal

Arrow keys walk round the lit ring, Enter picks (or opens a group and moves into it), Escape closes
a group first and then the ring, and a press outside closes it. Sectors are 44 px or more across
on touch. The ring is kept inside the viewport, which is why its centre can sit away from the click.

## On a touch screen, a held finger is the right-click

A tablet has no right button, so a finger or a pen held still for half a second, moving less than
ten pixels, dispatches a `contextmenu` where it is held (`src/longPress.ts`). It is installed once,
on the window, rather than beside each handler: every surface that answers a right-click answers a
long press the day it is written. Movement past the slop cancels it, because a held finger that
travels is a pan or a drag; so does a second finger. The release that follows is swallowed when a
handler took the menu, and the hub, which is inert, is what the finger rests on.

A drag the timeline arms by holding (`timeline.md`) takes the press over and opens the ring itself
when the hold is released in place.

## Run it, or ask for the rest

A row the click answered in full **runs**; one still owing an argument goes to the **command bar**
with the caret where the next value goes. The bar is a form for collecting arguments, so opening it
over a finished line would ask a question with no blanks in it. What a command changes is undone by
Ctrl+Z, because every command runs inside the same journal.

**The exception is `confirm:` in `commands.yaml`**, for the few rows that destroy more than one
Ctrl+Z is trusted to bring back in the musician's mind: `track delete` takes a lane and its whole
chain. Only the ring asks (`menuConfirm.ts`); a line typed in the bar was already deliberate.

## `menu:` narrows, and only narrows

Deriving on the arguments alone offers a command wherever its first argument fits, which is
sometimes a lie about what was clicked: a track answers `<track>`, so a track would draw every
`event …` row. A command may say where it belongs with `menu:` in `commands.yaml`, a list of the
entities in `MENU_ENTITIES` (`apps/k7-daw-wasm/verbs/src/palette.rs`). It names what is under the
pointer, not what the verb acts on: `event add` takes a track and belongs on a track, `event
remove` takes the same track and belongs on the event.

It only ever narrows. It cannot add a row whose arguments the click does not answer, so every entry
is still a line you could type. A node holding a rack is a node and a rack at once, and a row placed
on either is offered.

## A range verb needs the rectangle, not the click

A placement answers where it starts and nothing more, one argument short of every verb that takes a
span. So a clip and a lane position carry `sel`, the rectangle the click landed in, and the range
verbs are derived from three slots rather than two and arrive complete. Without a rectangle the verb
arrives short and the bar collects the range.

## What is written by hand, and why

The catalogue describes arguments, not handlers, so a few rows cannot be derived. Each is named by
hand and carries a message key the page turns into words in its language.

- **The shell's own commands.** `ui file`, `ui midi learn` and the unbind of a controller are not in
  the catalogue.
- **A group** answers `track mute` and `track solo` but is not a value the `tracks` provider lists.
- **A dangling module** keeps exactly the verbs that touch the graph file alone.
- **A rack pad** has rows named for the pad, since derived they would read `insert` twice.
- **The loop** acts on a selection a gesture swept, so its row is named for what it would do: set
  or clear.
- **A picture lane** is an audio lane's menu in picture's words, since the two families do not line
  up argument for argument.

A right-clicked event deliberately gets no `clip …` entry: it is a placement, and the material it
references may sit on other lanes too. `event process` treats the clicked placement alone.

The curated slots reach these through the row's message key (`name` in the file) when a verb has
several rows on one menu, and through the order of the slots when the same verb appears twice (a
rack's insert before and after).
