// useScratch.ts — a hand on a record: the signed rate its platters are driven at, throttled so the
// newest position wins, and letting go, which is never delayed or dropped since it hands the record
// back (docs/scratch.md).

import {
  platterKey,
  platterRate,
  plattersOf,
  scratchDelay,
} from "@studio/k7-wasm/desk";
import { type RefObject, useEffect, useRef } from "react";
import type { DeckId, DeckLoads, DeckTempos } from "./deckVocabulary";
import type { Deck } from "./engine";

export function useScratch(
  deck: Deck,
  loadsRef: RefObject<DeckLoads>,
  temposRef: RefObject<DeckTempos>,
  runningRef: RefObject<Partial<Record<DeckId, boolean>>>,
) {
  /** Which decks have a hand on them — so KEY is switched twice per gesture and not sixty times a second. */
  const scratching = useRef<Partial<Record<DeckId, boolean>>>({});
  /** The scratch throttle: when the last rate went out, the newest one waiting, and the timer carrying it. */
  const lastScratch = useRef(0);
  const scratchWaiting = useRef<Partial<Record<DeckId, number>>>({});
  const scratchTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (scratchTimer.current !== null)
        window.clearTimeout(scratchTimer.current);
    },
    [],
  );

  /** One scratch, straight at the platters. The THROTTLE is above it — docs/scratch.md. */
  const send = (deckId: DeckId, rate: number | null) => {
    const platters = deck.engine
      ? plattersOf(deckId, loadsRef.current[deckId])
      : [];
    if (!platters.length) return;
    // A hand on the record is a VARISPEED, always — `platterKey` is where that rule lives.
    const holding = rate !== null;
    const key = !!scratching.current[deckId] !== holding;
    if (key) scratching.current[deckId] = holding;
    // Letting go hands it back to whatever it was doing — the rate the DOCUMENT would have sent.
    const back = platterRate(
      temposRef.current[deckId],
      !!runningRef.current[deckId],
    );
    for (const id of platters) {
      if (key)
        deck.engine?.setPluginParam(
          id,
          "Key",
          platterKey(temposRef.current[deckId], holding),
        );
      deck.engine?.setPluginParam(id, "Rate", rate === null ? back : rate);
    }
  };

  /** Drive the record by hand: a signed rate, or `null` to hand it back. */
  const scratch = (deckId: DeckId, rate: number | null) => {
    // Letting go is never delayed and never dropped: it is what hands the record back — docs/scratch.md.
    if (rate === null) {
      if (scratchTimer.current !== null) {
        window.clearTimeout(scratchTimer.current);
        scratchTimer.current = null;
      }
      scratchWaiting.current = {};
      send(deckId, null);
      return;
    }
    const now = performance.now();
    const wait = scratchDelay(now - lastScratch.current, rate);
    if (wait <= 0) {
      lastScratch.current = now;
      send(deckId, rate);
      return;
    }
    // Too soon: keep the NEWEST rate and let the timer carry it, so the hand's last position wins.
    scratchWaiting.current[deckId] = rate;
    if (scratchTimer.current !== null) return;
    scratchTimer.current = window.setTimeout(() => {
      scratchTimer.current = null;
      lastScratch.current = performance.now();
      const due = scratchWaiting.current;
      scratchWaiting.current = {};
      for (const [d, r] of Object.entries(due)) send(d as DeckId, r);
    }, wait);
  };

  /** Is a hand on this deck's record? */
  const underHand = (deckId: DeckId) => !!scratching.current[deckId];

  return { send, scratch, underHand };
}
