# instruments.md — the sampled instruments a machine downloads

The engine plays SFZ instruments (`apps/k7-daw-engine/k7-runtime/docs/sfzPlugin.md`) whose samples run from
8 MB to 750 MB. `src/instruments/` lists them and installs them under `<state>/instruments/<name>/`,
and a module names one as `@instruments/<name>/<file>.sfz`.

## The machine keeps what its musician chose

**Nothing is downloaded until it is asked for**, on k7's engine settings page under the desktop app
(`apps/k7-daw-frontend/docs/localApp.md`), in the Downloads section of k7's settings inside the Android
app (`apps/k7-daw-engine/k7-runtime/docs/android.md`), or in `instruments` in the command-line engine's config file —
`["all"]` keeps every one (`supervisor.md`). The list runs to gigabytes — the piano alone is 750 MB, the drum
kits more — and a machine that never plays a piano should not pay for one. What is chosen is
remembered in `engine-host.json` as `instruments`, the names this machine keeps:

- **A kept instrument is fetched whenever it is missing**: at each supervisor start, and again
  when the list pins a newer archive, so a machine that leaves a network has what it chose.
- **Absent is not empty.** A home that has never chosen is settled on its first boot to the
  instruments already installed there, so an update keeps what an older supervisor fetched and
  downloads nothing new. An empty list is a choice to keep nothing, and stays one.
- **`STUDIO_INSTRUMENTS=all` keeps them all** and outranks the setting, for a host with nowhere to
  choose. No app sets it: each has a Downloads section, and a phone is the host that can least
  afford gigabytes it did not ask for, often over a metered network.

**One at a time, in the order asked.** The queue runs in a task of its own; the engine plays
while it runs, and a song that names an instrument still missing loads it the moment it lands.
A queued one can be cancelled. A running one cannot — the worker would write into a folder being
deleted — and the supervisor refuses the removal with a reason rather than guessing.

**Remove deletes the marker first**, then the folder and whatever a cut-short install left
beside it, so a removal that stops halfway reads as not installed, never as a whole instrument.
An engine still playing it keeps what it already loaded until its next load.

**k7 asks the ENGINE, not the supervisor**, whether an instrument is here
(`apps/k7-daw-backend/packages/k7-runtime-server/docs/protocol.md`, `instrument-status`): the engine is the one a browser
already talks to, and the files are where the engine reads them.

**The supervisor, not a server.** The files come from their origin straight onto the machine that
plays them: through a server they would be stored once per account and copied again across the
tunnel to every engine. The supervisor already owns this machine's network and outlives every
session, which is what a download of that size needs.

## Pinned by the archive's hash

Each entry is a URL and the SHA-256 of what it serves. An archive whose hash differs is **refused**,
never installed: an upstream that changed its file would otherwise change a song's sound under it.
The piano is a GitHub commit's zip, which cannot change; the No Budget Orchestra's and the clavinet
(Musical Artifacts) are plain files on a web server, which could, and would then fail loudly until
the list is updated.

## A family of a repository, fetched file by file

VSCO 2 CE is one repository of 3.2 GB: strings, brass, woodwinds, percussion and keys. Its only archive
is the whole of it, and a musician who wants a violin section should not download a tuba. So
`vsco-strings`, `vsco-brass`, `vsco-woodwinds` and `vsco-percussion` are each a **manifest**
(`src/instruments/manifests/`): the URL of the repository at one commit, then every file the family
needs with its size and its git blob SHA-1.

| choice | why |
|---|---|
| the manifest is compiled into the supervisor, and ITS SHA-256 is the instrument's pin and marker | the pin then covers every file at once, and a manifest that lists another commit or another file is a new instrument the machine fetches again, as a newer archive is |
| each file is checked against its git blob SHA-1 as it lands | the SHA-1 is what the repository's tree already records, so the manifest is written without downloading 3 GB once to hash it; the commit in the URL keeps the content fixed, the SHA-1 catches a server that serves something else |
| a family is the programs whose samples all lie under its folder, and those samples | VSCO's `.sfz` sit at the repository's root and name their samples through `default_path`; a family keeps the root layout, so every program plays unchanged, the keyswitched and the other articulations included |
| the files land in `<name>.files`, each as a `.part` renamed once verified; the folder is renamed into place whole and the marker written last | a file there is trusted without a second read, a cut download fetches only what is missing, and a half-fetched family never reads as installed |
| `raw.githubusercontent.com`, one GET per file, through the same `download.rs` | the files are 100 KB to 7 MB, and a `.part` is resumed as an archive's is |

**Writing a manifest.** `examples/instrument_manifest.rs` reads the repository's tree at one commit, as
`gh api "repos/<owner>/<repo>/git/trees/<commit>?recursive=1" --jq '.tree[] | select(.type=="blob") | "\(.sha)\t\(.size)\t\(.path)"'`
prints it, and a folder holding the root `.sfz` files, and prints the family's manifest; it refuses a
program that names a sample the tree does not hold, and a program that uses `#include` or `#define`, which it
does not follow. A test holds every k7-core module that names a family to a program its manifest lists.

## Installed only when whole

The archive is downloaded beside the folder (`<name>.zip.part`), unpacked into a sibling, renamed
into place, and the marker `.k7-archive` — the hash it came from — written last. `installed` reads
that marker: a download cut short leaves no marker, only its `.part`, and is taken up again at the
next supervisor start; a list that pins a NEW archive replaces an older install. A name in the
archive that would land outside the folder is refused. One folder and nothing else at the top — what
GitHub serves — is dropped, so `<file>.sfz` sits directly under `<name>/`.

## A cut download is resumed, and the hash still judges the whole

The largest archive is over a gigabyte, and the machine that fetches it is often a phone, killed in
the background or moved between networks. Started over each time, it might never land. So a `.part`
left behind is RESUMED: `download.rs` asks for the bytes past its length with a `Range` header.

- **206 starting at that length** — the answer is appended to the `.part`.
- **200** — the server cannot resume (GitHub's generated zips, the piano among them), and the
  answer replaces the `.part` whole.
- **416 naming the `.part`'s own length as the size** — it is already whole: nothing is fetched,
  and the hash decides.
- **416 otherwise, or a 206 starting elsewhere** — what is there is no prefix to trust: dropped, and
  the download starts from zero in the same call.

A transfer cut short keeps what it brought, and an error page never lands in the `.part`.

Nothing in a resume is trusted beyond what the hash proves: the WHOLE `.part` is hashed before it is
unpacked, as it would be after one uninterrupted download. A resumed archive that does not match is
deleted and the error says the next try downloads it whole, since a mismatch there can be a bad
prefix rather than an upstream change. A verified archive that fails to unpack is kept, so the next
try finds it whole and fetches nothing.

## What an app shows

The snapshot carries `instruments`, every row of the Downloads tab, and `downloads`, absent when
nothing is queued or fetching (`hostProtocol.md`). An app draws ONE status line from the
latter: the first one's label and percentage, how many more wait, and a failure that stays until
it is retried or the next start; and its status keeps a spinner, not the green dot, until
none is left to fetch, since a song naming a missing one would play silent. A frame is emitted per
whole percent at most, since each one redraws the line.

**The total is the pinned size**, never the server's: GitHub serves the piano chunked, with no
length.

## How the supervisor's part runs them

| choice | why |
|---|---|
| the catalogue, the disk store and the install are `src/instruments/`; the queue, the rows and the commands are the part `parts/instruments` | the store and the install are blocking or pure and testable with no core; the part holds only state |
| the download is `src/download.rs`, over `http::client` | `http::send` returns a whole body as text, which a gigabyte archive cannot be; the client is built per hop, so each redirect is a fresh connection |
| redirects are followed (ten at most), never from https down to http; the `Range` is sent again on each hop | codeload and the mirrors redirect; the hash would catch a swapped file, but a downgrade is refused before it |
| the answer's status says what the `.part` becomes: 206 from its length appends, 200 replaces, 416 naming its length means whole, anything else drops it and starts once more | a server that cannot resume (GitHub's generated zips) must still land; a second dropped prefix is an error, never a loop |
| the timeout bounds the connect, the wait for an answer and each wait between chunks, 60 s each | a stalled line fails and resumes next time; a bound on the whole request would be hit by a slow phone line |
| a `.part` is written as the answer arrives, since the status is known first | the status decides what the `.part` becomes before a byte is written |
| `zip` unpacks, a name is checked on its own, backslashes read as separators | a name that climbs out is refused before anything is written, whatever platform made the archive |
| the part keeps its OWN copy of what the machine keeps, and asks the core to save it | the core's copy follows a tick behind a change it was asked for, so a second command would otherwise read a stale list |
| the first boot settles the choice in the part's boot, which the core awaits before the engine starts | the settings are saved before anything can read them |
| the fetch of what is kept starts at the first engine up, not at boot | the registry part measures the machine at boot and a download would spoil the measure; a machine whose engine cannot start fetches nothing until it can |
| a worker is aborted when the supervisor goes | a transfer outlives no supervisor; the `.part` it leaves is what the next start resumes |
