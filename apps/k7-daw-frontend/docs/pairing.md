# Pairing a device with an engine

What the engine decides and why is `apps/k7-daw-backend/packages/k7-runtime-server/docs/pairing.md`; this page
is what k7 draws around it.

## The page sends no pairing request

The page draws no request screen and no copy promises one. With **Available on the local network** off, the
engine listens on this machine alone; with it on, a private peer drives it unpaired, and another device's
surface goes through that device's front (`apps/k7-daw-backend/docs/lan.md`), so the page never dials an
engine that would answer "pair first". The Surfaces tab reads "Not trusted" for a device whose engine did
not take this one.

`@studio/engine-browser/pairing` still holds the page's half of a paired socket: the key kept per engine,
sent as the first frame, and forgotten when the engine refuses it. Nothing in the page writes such a key,
so a request screen is the piece to add if an engine is ever dialled directly over the network.

## Where it is answered

On the machine, in two places, and the engine's list is the only state either keeps:

- **The editor**, as cards in the top-right corner (`pairing/PairRequestsPrompt.tsx`). Not a modal:
  the person at the machine may be in the middle of a take, and a request that waits two minutes can
  wait for them. The cards are not toasts: a card holds the code and two answers and lives as long as the engine's list does, none of which the Toaster models. A card leaves when the engine's list drops it, whoever answered — the app's own panel, another tab,
  the settings page, or the clock.
- **`/settings`**, the Paired devices section (`settings/PairedDevicesSection.tsx`): the same requests,
  and the paired devices with Revoke. It is the only place a device is revoked from a browser, since
  revoking is done rarely and on purpose — the reasoning that made settings a page (`settings.md`).

Every card shows the request's code, because approving is the one moment a stranger on the same
network could slip in: the person approves the code the asking device shows.

## From anywhere else

Only the machine may manage pairings. Elsewhere the engine refuses, and the settings section says
where to go instead of showing an empty list, which would read as "nothing is paired". The editor
asks every engine for its requests and ignores that refusal, since it is the expected answer on a
LAN device rather than trouble worth a line in the log.
