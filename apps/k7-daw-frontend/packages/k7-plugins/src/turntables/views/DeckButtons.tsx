// DeckButtons.tsx — the three button clusters a deck carries: its FX row (censor, echo-out, cue),
// one cue slot, and the sync button. Independent of the column that mounts them, which is why they
// are not in DeckSide.tsx. See ../../docs/fx.md, ../../docs/cues.md and ../../docs/bpm.md.

//
// It DRAWS the decks and owns nothing about them. The document — what is loaded, what it plays
// at, every gesture that changes either — is `useDeckSet`, held by Studio, because this view is
// unmounted the moment somebody opens the graph and a set does not stop existing then.

import { Button } from "@studio/ui/button";
import { Headphones, Link2, Repeat, Undo2 } from "@studio/ui/icons";
import { usePointerFollow } from "@studio/ui-timeline/drag";
import { m } from "../../paraglide/messages.js";
import { deckAttr, KEY_BUTTON, LIT } from "./neon";

/** A deck's two MOMENTARY effects — held, never toggled. See ../../docs/fx.md.
 *
 * `onPointerUp` AND `onPointerLeave`, because a press that ends off the button still has to end:
 * without the second one a censor whose hand slid away leaves the record running backwards. */
export function FxButtons({
  side,
  censorable,
  onCensor,
  echoLive,
  echoingOut,
  onEchoOut,
}: {
  side: "A" | "B";
  /** A record has to be on the deck for running it backwards to mean anything. */
  censorable: boolean;
  onCensor: (on: boolean) => void;
  /** Does the project wire an echo for this deck? Unwired is ordinary, like an unwired cue. */
  echoLive: boolean;
  echoingOut: boolean;
  onEchoOut: (on: boolean) => void;
}) {
  const follow = usePointerFollow();
  // The release is followed on the window: a button disabled mid-hold loses its own handlers, and the effect would stay on.
  const held = (on: (down: boolean) => void, enabled: boolean) =>
    enabled
      ? {
          onPointerDown: (e: React.PointerEvent) => {
            on(true);
            follow(e, { end: () => on(false), cancel: () => on(false) });
          },
          onPointerLeave: () => on(false),
        }
      : {};
  return (
    <div
      className="flex shrink-0 items-center gap-1"
      data-deck={deckAttr(side)}
    >
      <Button
        size="sm"
        variant="secondary"
        disabled={!censorable}
        className={`${KEY_BUTTON} text-xs`}
        title={
          censorable ? m["fx.censor"]({ side }) : m["fx.censorEmpty"]({ side })
        }
        {...held(onCensor, censorable)}
      >
        <Undo2 className="h-3.5 w-3.5" />
      </Button>
      <Button
        size="sm"
        variant={echoingOut ? "default" : "secondary"}
        disabled={!echoLive}
        className={`${KEY_BUTTON} text-xs ${echoingOut ? LIT : ""}`}
        title={echoLive ? m["fx.echoOut"]({ side }) : m["fx.noEcho"]({ side })}
        aria-pressed={echoingOut}
        {...held(onEchoOut, echoLive)}
      >
        <Repeat className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

/** One deck in the headphones — pre-fade, so the crossfader does not reach it. See ../../docs/cue.md. */
export function CueButton({
  side,
  on,
  wired,
  live,
  onClick,
}: {
  side: "A" | "B";
  on: boolean;
  /** Does the PROJECT wire a send for this deck? Unwired is ordinary, not a fault — ../../docs/cue.md. */
  wired: boolean;
  /** …and can this MACHINE play it? Two halves, two sentences: a button that lit and lied is worse. */
  live: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      size="sm"
      variant={on ? "default" : "secondary"}
      disabled={!live}
      className={`${KEY_BUTTON} ${on ? LIT : ""}`}
      data-deck={deckAttr(side)}
      title={
        // The reason, not the rule — and WHICH of the two is missing, since the fixes are different.
        !wired
          ? m["hp.noSend"]({ side })
          : !live
            ? m["hp.noPair"]()
            : on
              ? m["hp.on"]({ side })
              : m["hp.off"]({ side })
      }
      onClick={onClick}
      aria-pressed={on}
    >
      <Headphones className="mr-1 h-3.5 w-3.5" />
      {side}
    </Button>
  );
}

/** One end of the sync pair: "this deck leads" — two buttons, ONE choice. See ../../docs/bpm.md. */
export function SyncButton({
  side,
  on,
  enabled,
  beats,
  onClick,
}: {
  side: "A" | "B";
  on: boolean;
  enabled: boolean;
  /** Can the two decks' beats be aligned, or only their tempos? */
  beats: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      size="sm"
      variant={on ? "default" : "secondary"}
      disabled={!enabled}
      className={`${KEY_BUTTON} ${on ? LIT : "border-neon/40"}`}
      data-deck={deckAttr(side)}
      title={
        !enabled
          ? m["sync.needTempo"]()
          : !beats
            ? m["sync.tempoOnly"]({ side })
            : on
              ? m["sync.leads"]({ side })
              : m["sync.onto"]({ side })
      }
      onClick={onClick}
    >
      <Link2 className="mr-1 h-3.5 w-3.5" />
      SYNC {side}
    </Button>
  );
}
/** …read off the desk, so a third deck would not mean a third copy of these eleven lines. */
