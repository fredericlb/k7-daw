// DeskBar.tsx — the desk's foot: three glowing pills, deck A's sync and effects, what both share (the
// headphones, the metronome, refresh, the master meter) and deck B's. One deck at a time on a narrow
// desk, its pill alone shown. See ../../../docs/turntables/mix.md.

import { Button } from "@studio/ui/button";
import { AudioLines, Music, RefreshCw } from "@studio/ui/icons";
import { m } from "../../paraglide/messages.js";
import { type Prewarm, prewarming } from "../prewarm";
import type { DeckSet } from "../useDeckSet";
import { CueButton, FxButtons, SyncButton } from "./DeckButtons";
import { MasterMeter } from "./MixerColumn";
import { deckAttr, KEY_BUTTON, LIT, NEON_BAR } from "./neon";

const PILL = `flex shrink-0 items-center gap-1.5 rounded-full p-1 ${NEON_BAR}`;

export function DeskBar({
  decks,
  ready,
  warm,
  onRefresh,
  only,
}: {
  decks: DeckSet;
  ready: boolean;
  warm: Prewarm;
  onRefresh: () => void;
  /** The one deck tab shown, whose pill alone is drawn; null shows both. */
  only: "A" | "B" | null;
}) {
  const { tempos, master } = decks;
  /** One end of the bar: this deck's sync and its two MOMENTARY gestures — see ../../../docs/turntables/fx.md. */
  const deckPill = (side: "A" | "B") => {
    const id = side === "A" ? "deckA" : "deckB";
    // At the two ENDS, flanking the middle: the button says who LEADS, not who follows.
    const sync = (
      <SyncButton
        side={side}
        on={master === id}
        enabled={!!tempos.deckA?.natural && !!tempos.deckB?.natural}
        beats={decks.canAlign}
        onClick={() => decks.toggleSync(id)}
      />
    );
    const fx = (
      <FxButtons
        side={side}
        censorable={decks.canCensor(id)}
        onCensor={(on) => decks.censor(id, on)}
        echoLive={decks.echoLive(id)}
        echoingOut={decks.echoingOut(id)}
        onEchoOut={(on) => decks.echoOut(id, on)}
      />
    );
    return (
      <div
        data-deck={deckAttr(side)}
        className={only !== null && only !== side ? "hidden" : PILL}
      >
        {side === "A" ? sync : fx}
        {side === "A" ? fx : sync}
      </div>
    );
  };

  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 desk:justify-between desk:gap-2 desk:px-4 desk:py-2">
      {deckPill("A")}
      <div className={PILL}>
        {/* The headphones, beside the metronome: both are about what YOU hear and not what the room does. */}
        {(["A", "B"] as const).map((side) => {
          const id = side === "A" ? "deckA" : "deckB";
          return (
            <CueButton
              key={side}
              side={side}
              on={decks.cueOn(id)}
              wired={decks.cueWired(id)}
              live={ready && decks.cueLive(id)}
              onClick={() => decks.toggleCue(id)}
            />
          );
        })}

        {/* Next to the transport since it is about what you HEAR, and dark unless a single beat exists. */}
        <Button
          size="sm"
          variant={decks.clicking ? "default" : "secondary"}
          className={`${KEY_BUTTON} ${decks.clicking ? LIT : ""}`}
          disabled={!ready || !decks.clickDeck}
          title={
            !ready
              ? m["mix.noEngine"]()
              : decks.clickDeck
                ? m["mix.metronome"]({
                    side: decks.clickDeck === "deckA" ? "A" : "B",
                  })
                : // The rule, said as the reason it is off rather than as a rule.
                  m["mix.metronomeOff"]()
          }
          onClick={decks.toggleMetronome}
          aria-pressed={decks.clicking}
        >
          <AudioLines className="h-4 w-4" />
        </Button>

        {/* Only while there is something left to analyse — ../../../docs/turntables/prewarm.md. */}
        {prewarming(warm) ? (
          <span
            className="shrink-0 font-mono text-[10px] text-fg-2 tabular-nums"
            title={m[warm.failed ? "mix.prewarmFailed" : "mix.prewarm"](warm)}
          >
            <Music className="size-3" /> {warm.done}/{warm.total}
          </span>
        ) : null}

        <Button
          size="sm"
          variant="ghost"
          className={`${KEY_BUTTON} text-xs`}
          title={m["mix.refresh"]()}
          onClick={onRefresh}
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>

        {/* The BLEND, and the only meter here that reads it — a channel meter is pre-fader. */}
        <div className="pr-2">
          <MasterMeter />
        </div>
      </div>
      {deckPill("B")}
    </footer>
  );
}
