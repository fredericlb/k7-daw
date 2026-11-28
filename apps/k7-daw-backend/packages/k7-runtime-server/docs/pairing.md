# Pairing — who may drive the engine over the LAN

The engine listens on loopback; only the musician's **LAN open** switch makes the supervisor set
`STUDIO_ENGINE_HOST=0.0.0.0`, because a
phone or a second laptop on the same network driving the transport from the stage is a real use, and
it must work at a venue with no internet. Without pairing, that same port let anyone on the room's
Wi-Fi drive a project, read the engine's token, and ask it to load a binary from a path of their
choosing.

So a LAN peer drives once **paired** — the musician approves the device once, on the machine, and the
device keeps a key it shows on every connection — or while the musician leaves the **LAN open**.

## The open LAN

A home or a rehearsal room is the network the engine is mostly on, and pairing every phone there is a
chore the room does not need. So the supervisor's `lanOpen` (`engine-host.json`, off by default, the
**Available on the local network** switch of the engine's settings page) makes the engine listen on every interface instead of loopback alone, from its next start, and lets a peer on a **private**
address drive unpaired: 10/8, 172.16/12, 192.168/16, 169.254/16, `fc00::/7`, `fe80::/10`
(`is_private`, `src/pairing/net.rs`). A public address — a port someone forwarded on a router — still
pairs, open or not; and the verbs that manage pairing stay the machine's own either way.

The engine learns it from the supervisor, not from its environment: a `lan-open` message on the
supervisor's own loopback socket, sent each time the engine comes up and each time the switch moves.
An engine nobody has told keeps the LAN **closed** — one started by hand, or by an older supervisor —
which is the side to fail on. Closing it drops at once every socket the open LAN let in
(`lanTrusted`) and draws a new door key: a phone that was driving must pair before it drives again. A message, rather than a
variable read at start, because a phone's engine cannot restart without the app's process doing so.

Open is a choice made for the room the product is for, and a café's Wi-Fi is what the switch is for.

## Loopback needs nothing, and that includes the relay

A peer whose address is loopback is the machine itself and is trusted outright — k7 open on the
machine, the supervisor, the file service. Traffic the SERVER relays, the tunnel,
also arrives from loopback, because the supervisor dials the engine on `127.0.0.1` to carry
it. That is right: the server authenticated the browser before relaying it (a session, then an engine
ticket), so pairing it again would be asking twice.

The consequence to keep in mind: "local" is decided by the peer address alone, once the page
check below has let the socket in. Anything that proxies
LAN traffic into the engine over loopback makes that traffic local, and must authenticate it first.

## Loopback pairs when the host runs with a launch secret

On a phone any app reaches loopback, and on a desktop any process does: a host that draws a launch
secret for its front (the desktop app, the phones, `apps/k7-daw-backend/docs/sessions.md`) also starts
its engine with `STUDIO_ENGINE_PAIR_LOOPBACK=1`. Then a loopback socket is a stranger until it shows the
engine's token as `{type:"pair", key}`, and is treated as an unpaired LAN peer meanwhile: the three
messages below, the 16 KB cap, the byte budget and the 150 s close. A socket that showed the token is the
machine — the token in `whoami`, the verbs that manage pairing, `render`, the musician's requests; one
that showed a device's key drives and is no more than that device.

The flag comes from the host and not from the front's secret itself, so the engine never holds the
secret. The front passes it to the supervisor it runs, whose engine inherits it; a phone's app sets it
before it starts its engine. Dev sessions, beds, test runs and an engine started by hand set none, and
keep loopback trusted by its address: nothing there stands between a local process and the front anyway.

Every client that knows the token shows it as its first frame, whichever mode the engine runs in (an
engine trusting loopback answers `paired` all the same): the supervisor's own socket, its render
socket and each tunnel channel it opens for a relayed browser, the front's relay when it dials an
engine directly, and the front reading its own door key. A page dialling the engine directly holds no
token: in this mode its loopback probe answers `needsPairing`, the relay through its own front ranks
first (`probe.ts`'s `orderHits`), and the page reaches the engine through the front it signed in to.

## A page from another site is closed at the handshake

Loopback trust is about the PEER, and every web page the musician has open is a loopback peer: any
site can run `new WebSocket("ws://127.0.0.1:8765")` from the browser on this machine. So before
pairing is even asked, the handshake's `Origin` header is checked (`Gate::refuse_origin`, with the rule in
`src/pairing/net.rs`'s `origin_allowed`), and a socket whose origin is not allowed is closed with code 1008
and never trusted — every message it sends before the close is dropped.

Allowed:

- **no `Origin` header** — a native client: the supervisor, a Node process such as k7's backend
  under the desktop app. A browser always sends one, so a page cannot pass for one of these;
- a `ws://` or `wss://` origin, which a browser never sends: some native WebSocket clients send
  one by default;
- every origin listed in `STUDIO_ENGINE_ALLOWED_ORIGINS`, comma-separated and matched exactly
  (scheme, host and port), and a loopback one of them under another of the machine's names
  (`localhost`, `127.0.0.1`, `[::1]`, same scheme and port). The supervisor sets the list to the origins of the
  fronts this machine is listed at (the desktop app's `http://127.0.0.1:18789`, a phone's own front, a dev
  session's or a bed's front), then the dev pages `K7_DEV_ORIGINS` names in its own environment (a Vite that
  serves the page on another port); a front added after the engine started counts from the engine's next start.

Not allowed: every other site, `k7.rocks` included (it serves documentation, never the app), every other
port of the machine (another local server's page is another site), `null` (a sandboxed frame, a `file:`
page) and anything that does not parse as an origin.

On a phone the engine is started by the app rather than spawned, and the supervisor's start frame
carries the same list as `origins`, which `EngineBridge.kt` exports as `STUDIO_ENGINE_ALLOWED_ORIGINS`
before it starts the engine.

## What an unpaired LAN peer may say

With the LAN closed, or from a public address: three things, and every other message is answered `{type:"error", code:"unpaired"}`:

- `whoami` (or `hello`) — answered with the id and `needsPairing: true`, and never the token nor the
  door key. A probe still learns an engine is there and that it wants pairing.
- `pair-request` — the request the musician approves.
- `pair` — a key, from a device already paired.

Machine-wide broadcasts skip untrusted sockets too: an unpaired peer hears its own refusals and
nothing else.

None of the three is more than a few hundred bytes, so a frame over **16 KB** from a socket not yet
trusted is refused before it is parsed (`screenFrameSize`). The socket accepts frames far larger
than that for a paired client's documents, and parsing one is the costly part, so without the cap
anyone on the room's Wi-Fi could make the engine parse megabytes of JSON per message for nothing.

The cap above runs once a frame is whole, and tungstenite buffers a frame whole before it is read, so
a socket of another machine not yet trusted also reads through a byte budget (`server/conn.rs`'s
`Capped`): 32 KB between two whole messages, the handshake's headers included, past which the read
fails and the socket closes; it lifts for good once the socket is trusted. Such a socket is also
closed when it is still not trusted after 150 s, a pairing request's two minutes and a margin.

Of the 32 sockets, 8 are kept for loopback (`LOOPBACK_RESERVED`) and at most 8 may be other machines'
sockets not yet trusted (`MAX_UNTRUSTED_REMOTE`): a LAN peer that opens sockets in a loop cannot shut
out the machine's own page, its supervisor or the relay.

## The flow, and why the code is shown on both sides

The device sends `pair-request` with a name ("iPhone · Safari"); the engine answers with a six-digit
code, which the device shows. The machine's own clients — k7 on the machine, and the app through
the supervisor — see the request with the same name, address and code, and the musician approves it
there. The code is what makes a request in a crowded room the right one: two "iPhone · Safari" can ask
at once, and the musician approves the one whose code is on the phone in their hand.

On approval the engine sends the device its key, once, on the socket that asked. The browser keeps it
per engine id and shows it as the first frame of every socket it opens to that engine.

Requests expire after two minutes and at most eight wait at once, one per socket: a peer cannot queue
the room. Approving, denying, listing and revoking are refused over the LAN, a paired device included
— a phone that drives cannot pair a second one.

## Keys

32 random bytes from the OS's generator, kept in `<state>/paired-devices.json` in clear, like the
engine's own token in `engine-id.json`: whatever can read that folder owns the machine already.
Compared in constant time. The file is readable by its owner only, and written aside and renamed, so a crash mid-write unpairs nobody;
an unreadable one pairs nobody, and the next approval rewrites it.

**Revoking** removes the key, closes that device's live connections and draws a new door key: an
unpaired phone must not keep driving until it happens to reconnect, nor keep a key to the LAN door. The device forgets a key the engine refuses, so it shows
"pair this device" again rather than failing in a loop.

**The engine's token stays on the machine.** `whoami` gives it to the machine's own sockets alone (every
loopback socket, or only the ones that showed it when loopback pairs), and `pair` takes it from a loopback
socket alone (`same_key`, in constant time). The token is permanent and opens the
machine's own file service, so a peer that once learned it would keep that access through an unpair or a
close of the LAN; no peer off the machine ever needs it. A relay that dials an engine on another machine
gets in by that engine's own rule (its open LAN), not by the token.

## The door's key

What another device's front shows at this device's LAN door (`apps/k7-daw-backend/docs/lan.md`) is the
**door key**: 32 random bytes the gate holds in memory, given in `whoami` as `lanKey` to every trusted socket
while the LAN is open, and to the machine's own sockets alone while it is closed: the door's switch is the
front's (a bed's `K7_LAN_OPEN`, a phone's host), so the front must read the key whether or not the engine
was told the LAN is open, and a loopback socket is the machine already. The gate draws it anew when the LAN closes and when
a device is unpaired, so a key read before either opens nothing after it. This device's front reads the
current key from its own engine over loopback and asks again every second.

A key per open LAN rather than per device: the door serves only while the LAN is open, and then every
private peer is trusted by the open LAN anyway, so a per-device key would buy nothing a fresh draw at each
close does not.

## What this does not do

It authenticates; it does not encrypt. The LAN path is plain `ws://`, so a device on the same network
that can sniff the traffic sees the key go by. That is the trade for working with no internet and no
certificate on a stage, and it is stated here so nobody builds on it as more than it is.

## The module (`src/pairing/`)


### The gate owns no socket

`Gate` takes a socket's id (`SocketId`, a `u64` the socket core numbers), the peer address and the
parsed message, and returns what to do (`Out`): reply to the sender, send to one socket, send to
every loopback socket, close a socket. The socket core carries it out.

- **Pure, so it tests with no network.** Every behaviour of the gate is a test that calls
  `screen_message` and reads the `Out`s.
- **Ids, never pointers.** A number cannot dangle, and a closed socket's id is dropped by
  `forget_socket`.
- **`Out` is ordered.** An approval sends the key to the device before it refreshes the musician's
  lists; the core sends in the order given.
- **Trust is the gate's, the verbs are the table's.** `screen_message` answers `None` for a verb the
  gate does not own, and the handler table runs it.

### The store's file

`paired-devices.json` is the file every installed engine already wrote, so it stays nlohmann's
`dump(2)` byte for byte (keys sorted, two spaces, no trailing newline), written aside and renamed,
readable by its owner only.

- **Held by fixtures in that format** (`fixtures/paired-devices.*.json`), read here and rewritten
  identical.
- **A store of another shape pairs nobody**: any field of the wrong type empties the list, and the
  file is moved aside as `paired-devices.json.corrupt-<seconds>`, so the next save cannot overwrite
  what a person might still recover. One that cannot be read (not absent: refused, failing) is kept,
  and nothing is saved over it for the session. Each case is said on stderr.
- **Written whole**: a temp of its own beside the file, synced, renamed over.
- **The clock is a function pointer**, so a test moves time for the two-minute expiry and the hourly
  save of "last seen" without sleeping.
- **Keys and codes come from `getrandom`**, the OS generator.

### A name is clipped in bytes

A request's name is cut at 64 bytes, and a character cut in two prints as U+FFFD, as the stored
names already read.
