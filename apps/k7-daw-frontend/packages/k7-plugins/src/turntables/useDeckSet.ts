// useDeckSet.ts — the two decks as a DOCUMENT: what is on them, what they play at, and every
// gesture that changes either. Held by Studio, not by a view, so it outlives the tab you are
// looking at. See docs/deckSet.md.
//
// OVER 500 LINES: what is left is one state machine whose refs and effects read each other (the
// tempos, the document's re-sends, the returned desk). Its reads, cues, scratch and knobs are
// beside it, and useDeckSet.test.ts covers the gestures — docs/deckSet.md.

import {
  type ParamKey,
  usePluginParamsOf,
} from "@studio/engine-browser/params";
import type { WebGraph } from "@studio/graph-model";
import {
  alignSeek,
  corrected,
  crossfadeLevels,
  type DeckPlaying,
  deckDocument,
  loopSpan,
  metronomeDeck,
  nudgedTempos,
  offlinePublish,
  platterRate,
  plattersOf,
  resolveBindings,
  stretchTargets,
  syncedTempos,
  valueFor,
  withKeylock,
  worthARebuild,
} from "@studio/k7-wasm/desk";
import { STEMS, type Stem, stemControl } from "@studio/k7-wasm/stems";
import type { MixView as MixViewFile } from "@studio/k7-wasm/text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { m } from "../paraglide/messages.js";
import { knob } from "./deckKnobs";
import {
  CENSOR_RATE,
  DECKS,
  type DeckId,
  type DeckLoads,
  type DeckTempo,
  type DeckTempos,
  ECHO_RANGE,
  EQ_BANDS,
  LEVEL_DB,
  MIX_CENTRE,
  NO_LOADS,
  TEMPO_SOURCE_PARAM,
} from "./deckVocabulary";
import type { Deck } from "./engine";
import {
  type BindingProblem,
  controlDriving,
  engineAgrees,
  enginePluginIds,
  hasPlugin,
  leavesByItsOwnPair,
  shownValue,
} from "./mixBindings";
import { MIX_VIEW_FILE } from "./mixView";
import { useCues } from "./useCues";
import { type DeckLoops, useDeckLoops } from "./useDeckLoops";
import { useDeskReads } from "./useDeskReads";
import { useDrawnNeedles } from "./useDrawnNeedles";
import { useScratch } from "./useScratch";

/** How often a tempo may reach the engine while a control moves — a rate rides in the document, docs/bpm.md. */
const LIVE_WARP_MS = 120;

/** How long after the last tempo a gesture from the GRAPH is over — it reports no release, docs/deckSet.md. */
const GRAPH_SETTLE_MS = 250;

/** A correction of a record's grid, held for the session. */
export interface GridFix {
  bpm?: number;
}

/** The desk, and its loop section — which is a hook of its own, see ./useDeckLoops.ts. */
export interface DeckSet extends DeckLoops {
  loads: DeckLoads;
  /** What the decks play at — already synced, so a slave shows the master's number. */
  tempos: DeckTempos;
  master: DeckId | null;
  /** Where the crossfader is: the hand, else the engine, else the centre. */
  mix: number;
  /** Bindings that could not be resolved — a typo about this project's own modules. */
  problems: BindingProblem[];
  /** A sentence about the desk itself, distinct from the set list's own troubles. */
  deskError: string | null;

  /** One deck's EQ knobs in dB, by band id. Absent is flat. */
  eqOf: (deck: DeckId) => Partial<Record<string, number>>;
  /** Does this deck have an EQ the engine has actually loaded? */
  eqLive: (deck: DeckId) => boolean;
  /** Where this deck's filter sits, −100..+100. Undefined until anything says. */
  filterOf: (deck: DeckId) => number | undefined;
  filterLive: (deck: DeckId) => boolean;
  /** The input TRIM in dB, ±12 — unity at rest, and the thing the channel meter is read against. */
  trimOf: (deck: DeckId) => number | undefined;
  trimLive: (deck: DeckId) => boolean;
  /** …and the CHANNEL FADER in dB, −60..+6. Not the crossfader — see docs/mix.md. */
  levelOf: (deck: DeckId) => number | undefined;
  levelLive: (deck: DeckId) => boolean;
  /** The echo's amount, 0 dry to 1 wet. Optional wiring, like the cue — docs/fx.md. */
  echoOf: (deck: DeckId) => number | undefined;
  echoLive: (deck: DeckId) => boolean;
  /** Which TRACK carries this deck's strip, for the meter to index — null when nothing says. */
  meterTrack: (deck: DeckId) => string | null;
  /** The compiled document's track ids, in the order the engine's `levels[]` uses. */
  trackOrder: string[];
  /** Does the PROJECT wire a headphone send for this deck, and has the engine loaded it? */
  cueWired: (deck: DeckId) => boolean;
  /** …and can this MACHINE play it — i.e. has it named a pair? Both, or the button lights and lies. */
  cueLive: (deck: DeckId) => boolean;
  /** …and is it open right now? */
  cueOn: (deck: DeckId) => boolean;
  /** How much of each stem this deck is REMOVING, 0..1 by stem. Absent is none of it. */
  stemsOf: (deck: DeckId) => Partial<Record<Stem, number>>;
  /** Does this deck have stem cuts the engine has actually loaded? False on a set that wires none. */
  stemLive: (deck: DeckId) => boolean;
  /** …and whether the record on it has stems to subtract — wired but unprepared is an ordinary state. */
  stemsReady: (deck: DeckId) => boolean;
  /** Can sync do its second half — put the two decks' beats together? */
  canAlign: boolean;

  /** Which deck's beat a click WOULD follow, or null when the desk cannot offer one — `metronomeDeck` holds the rule. */
  clickDeck: DeckId | null;
  /** Is it on? False whenever `clickDeck` is null, whatever was asked for before. */
  clicking: boolean;
  toggleMetronome: () => void;

  /** mix.k7x as it stands on disk — the CUE sheet, and what a cue is written back into. */
  mixText: string;
  /** The set list as text: `undefined` names no playlist, `null` is one not on disk (docs/setList.md). */
  playlistText: string | null | undefined;
  /** This deck's eight cue slots, positional. `null` is an empty button. */
  cuesOf: (deck: DeckId) => (number | null)[];
  /** Drop a cue where the press BEGAN, in seconds of the FILE — the deck's own needle, docs/cues.md. */
  setCue: (deck: DeckId, slot: number, sourceSeconds: number) => void;
  /** Send the transport to one. Nothing happens on an empty slot. */
  jumpCue: (deck: DeckId, slot: number) => void;

  /** Put a song on a deck and send it. */
  putOn: (deck: DeckId, load: NonNullable<DeckLoads[DeckId]>) => void;
  /** Forget a deck's tempo — a new record starts at its OWN. */
  clearTempo: (deck: DeckId) => void;
  /** Is this deck holding the pitch while the tempo moves? — docs/bpm.md. */
  keylock: (deck: DeckId) => boolean;
  toggleKeylock: (deck: DeckId) => void;
  /** The analysis landed: this deck's scale, home notch and beat grid. */
  measured: (deck: DeckId, tempo: DeckTempo) => void;
  /** What a correction this session said about the record on this deck — its tempo (docs/grid.md). */
  gridOf: (deck: DeckId) => GridFix;
  /** The record's KEY, `C# minor`, or "" — docs/grid.md. */
  keyOf: (deck: DeckId) => string;
  /** Take a corrected tempo for this session. */
  correctTempo: (deck: DeckId, bpm: number) => void;

  nudge: (deck: DeckId, bpm: number) => void;
  release: () => void;
  toggleSync: (deck: DeckId) => void;
  crossfade: (value: number) => void;
  turnEq: (deck: DeckId, band: string, dB: number) => void;
  turnFilter: (deck: DeckId, value: number) => void;
  turnTrim: (deck: DeckId, dB: number) => void;
  turnLevel: (deck: DeckId, dB: number) => void;
  turnEcho: (deck: DeckId, wet: number) => void;
  /** Run this deck's record BACKWARDS while held — a platter gesture, no module at all (docs/fx.md). */
  censor: (deck: DeckId, on: boolean) => void;
  /** Can it be censored? A record has to be turning for running it backwards to mean anything. */
  canCensor: (deck: DeckId) => boolean;
  /** Cut the channel and leave the echo ringing — two of the desk's OWN controls, docs/fx.md. */
  echoOut: (deck: DeckId, on: boolean) => void;
  /** Is it held right now? The button reads what it wrote, like the cue does. */
  echoingOut: (deck: DeckId) => boolean;
  /** Take one instrument out of this deck's record — 0 leaves it in, 1 removes it. */
  turnStem: (deck: DeckId, stem: Stem, cut: number) => void;
  /** Put this deck in the headphones, or take it out — pre-fade, so the crossfader does not touch it. */
  toggleCue: (deck: DeckId) => void;
  /** Drop this deck's needle on a second of its RECORD. The other deck does not move — docs/scratch.md. */
  place: (deck: DeckId, source: number) => void;
  /** Shove it by `seconds`, signed — the same mechanism said as a push. NOT `nudge`, which is the pitch fader. */
  shove: (deck: DeckId, seconds: number) => void;
  /** Where this deck's needle is in its FILE right now — what a scrub draws while it drags. */
  sourceNow: (deck: DeckId) => number;
  /** The same needle per deck, RAW and stable — what a cue is written at (docs/turntables/needleClock.md). */
  rawNeedle: Record<DeckId, () => number>;
  /** …and STEERED between frames, also stable — what the band and the wedge draw, never a value stored. */
  drawnNeedle: Record<DeckId, () => number>;
  /** Is this deck turning? Its platter's own answer — the one transport speaks for none of them. */
  running: (deck: DeckId) => boolean;
  /** Start or stop THIS deck — its platter's `Rate`, which the one transport does not decide (docs/turntable.md). */
  toggleDeck: (deck: DeckId) => void;
  /** Drive the record by hand: a signed rate, or `null` to hand it back to what it was doing. */
  scratch: (deck: DeckId, rate: number | null) => void;
  /** Can it be scratched at all? Only an EMPTY deck cannot — everything else is on a platter. */
  canScratch: (deck: DeckId) => boolean;
  /** …and whether it may be, which is what greys the button rather than letting it lie. */
  canStartAlone: (deck: DeckId) => boolean;
  /** A knob turned in the GRAPH: the declared binding read backwards — see docs/deckSet.md. */
  fromGraph: (module: string, name: string, value: number) => void;
}

export function useDeckSet(
  deck: Deck,
  project: string,
  graph: WebGraph | null,
  /** The file service's change token — refetch the compile when the project moves on disk. */
  rev: string,
  /** The bindings, when the HOST already holds them — keep its identity stable, see docs/deckSet.md. */
  mapping?: MixViewFile,
  /** The playlist this surface names, by NAME — passed and not read, same reason as `mapping`. */
  playlist?: string,
): DeckSet {
  const [loads, setLoads] = useState<DeckLoads>(NO_LOADS);
  const [faders, setFaders] = useState<DeckTempos>({});
  const [master, setMaster] = useState<DeckId | null>(null);
  const [held, setHeld] = useState<number | undefined>(undefined);
  const [eq, setEq] = useState<Record<string, number>>({});
  /** Which decks the USER has started. A platter carries its own transport — see docs/turntable.md. */
  const [started, setStarted] = useState<DeckPlaying>({});
  const [deskError, setDeskError] = useState<string | null>(null);
  const loadsRef = useRef(loads);
  loadsRef.current = loads;
  const { mixText, cueSheetRead, cuesOf, setCue, cueAt } = useCues(
    project,
    loads,
    loadsRef,
    setDeskError,
  );

  const { view, compiled, playlistText } = useDeskReads(
    project,
    rev,
    mapping,
    playlist,
    cueSheetRead,
  );

  const wiring = useMemo(() => resolveBindings(view, graph), [view, graph]);
  // Only the params a control is bound to: a frame of any other watched plugin re-renders no desk.
  const bound = useMemo(
    () =>
      wiring.bindings.flatMap((b): ParamKey[] =>
        b.pluginId ? [{ id: b.pluginId, name: b.param }] : [],
      ),
    [wiring],
  );
  const live = usePluginParamsOf(deck.params, bound);
  // A DECK's switch, so it survives the record on it — `clearTempo` wipes the tempo and not this.
  const [keylocks, setKeylocks] = useState<Partial<Record<DeckId, boolean>>>(
    {},
  );
  const tempos = useMemo(
    () => withKeylock(syncedTempos(faders, master), keylocks),
    [faders, master, keylocks],
  );
  const plugins = useMemo(() => enginePluginIds(compiled), [compiled]);
  const stretches = useMemo(
    () => stretchTargets(wiring.bindings, tempos, plugins),
    [wiring, tempos, plugins],
  );
  const bindingFor = useCallback(
    (control: string) => wiring.bindings.find((b) => b.control.id === control),
    [wiring],
  );
  const mix = shownValue(bindingFor("crossfade"), held, live) ?? MIX_CENTRE;
  const canAlign = DECKS.every((d) => tempos[d]?.phase !== undefined);
  // Asked for, not necessarily happening: the wish is kept and the possibility derived (docs/metronome.md).
  const [wantsClick, setWantsClick] = useState(false);
  const clickDeck = useMemo(
    () => metronomeDeck(loads, tempos, master),
    [loads, tempos, master],
  );
  const click = wantsClick ? clickDeck : null;

  /** Which decks are ACTUALLY turning. Every platter answers for itself; the transport commands none. */
  const running: DeckPlaying = useMemo(
    () =>
      Object.fromEntries(
        // Every loaded deck plays off platters, which the transport does not command; an empty one is not running.
        DECKS.map((d) => [d, !!loads[d] && !!started[d]]),
      ),
    [started, loads],
  );
  const runningRef = useRef(running);
  runningRef.current = running;

  // A mirror read by `commit`: `pointerup` can beat React's re-render, and a stale closure sends one step old.
  const latest = useRef(stretches);
  latest.current = stretches;
  // The state a STALE copy of this object must still read correctly — see docs/deckSet.md.
  const fadersRef = useRef(faders);
  fadersRef.current = faders;
  const keylocksRef = useRef(keylocks);
  keylocksRef.current = keylocks;
  // …and the derivations a stale caller would otherwise map through, for the same reason.
  const derived = useRef({ wiring, plugins, master });
  derived.current = { wiring, plugins, master };
  const temposRef = useRef(tempos);
  temposRef.current = tempos;
  const dragging = useRef(false);
  /** What the engine was last told to stretch by — the drag compares against this, not the previous frame. */
  const sentRef = useRef<DeckTempos>({});
  const lastWarp = useRef(0);
  const warpTimer = useRef<number | null>(null);
  const settle = useRef<number | null>(null);

  const { send, scratch, underHand } = useScratch(
    deck,
    loadsRef,
    temposRef,
    runningRef,
  );

  const commit = useCallback(
    (next: DeckTempos = latest.current, on: DeckLoads = loadsRef.current) => {
      // `deck.engine` is the readiness guard and not the route — `sendProject` is, see `Deck.sendProject`.
      if (deck.engine)
        deck.sendProject(
          deckDocument({
            compiled,
            loads: on,
            mix,
            tempos: next,
            click,
            // A PLATTER has no transport to read, so which decks turn rides in the document.
            playing: runningRef.current,
          }),
        );
    },
    [deck.engine, deck.sendProject, mix, compiled, click],
  );
  const commitRef = useRef(commit);
  commitRef.current = commit;

  /** A deck's needle onto second `source` of its record, the TRANSPORT untouched — docs/turntable.md, in the engine. */
  /** A repeated seek made distinguishable: a param is a level, so cue 1 twice would jump once. */
  const seekWobble = useRef(0);

  const place = useCallback(
    (deckId: DeckId, source: number) => {
      const stored = fadersRef.current[deckId];
      // No measured length yet means no fraction to seek by, and a guess would drop the needle elsewhere.
      if (!stored || !(stored.seconds > 0) || !deck.engine) return;
      seekWobble.current = seekWobble.current ? 0 : 1e-9;
      const at =
        Math.min(1, Math.max(0, source / stored.seconds)) + seekWobble.current;
      // ALL of them: a separated record is four platters that must land on the same groove.
      for (const id of plattersOf(deckId, loadsRef.current[deckId]))
        deck.engine.setPluginParam(id, "Seek", at);
    },
    [deck.engine],
  );
  const placeRef = useRef(place);
  placeRef.current = place;

  /** A deck's needle in its RECORD, off its platter's own clock — the one position reader there is. */
  const needle = useCallback(
    (deckId: DeckId): number => {
      // The FIRST of them: four parts share a position, so asking one is asking all four.
      const [first] = plattersOf(deckId, loadsRef.current[deckId]);
      return (first && deck.platters.current?.[first]) || 0;
    },
    [deck.platters],
  );
  const needleRef = useRef(needle);
  needleRef.current = needle;
  const rawNeedle = useMemo(
    () =>
      Object.fromEntries(
        DECKS.map((d) => [d, () => needleRef.current(d)]),
      ) as Record<DeckId, () => number>,
    [],
  );
  // Read through a ref: the loop section is built below, and a drawn read only ever happens after it.
  const loopingRef = useRef<DeckLoops | null>(null);
  const drawnNeedle = useDrawnNeedles({
    raw: (d) => needleRef.current(d),
    // Under a hand the rate is the hand's, changing faster than a frame reports it: draw the needle as it is.
    rate: (d) =>
      underHand(d)
        ? 0
        : platterRate(temposRef.current[d], !!runningRef.current[d]),
    loop: (d) =>
      loopSpan(loopingRef.current?.loopOf(d) ?? null, temposRef.current[d]),
  });

  // The click is in the DOCUMENT, so it is a re-send; keyed on the deck it follows, not on the wish.
  const sentClick = useRef<DeckId | null>(null);
  useEffect(() => {
    if (sentClick.current === click) return;
    sentClick.current = click;
    commitRef.current();
  }, [click]);

  // …and so is a platter's `Rate`: starting a deck is a document, not a transport verb.
  const sentRunning = useRef("");
  useEffect(() => {
    const key = DECKS.map((d) => (running[d] ? "1" : "0")).join("");
    if (sentRunning.current === key) return;
    sentRunning.current = key;
    commitRef.current();
  }, [running]);

  // The transport FOLLOWS the decks. It carries only the click now, so it has no reason of its own
  // to roll or stop, and the desk has no button for it — docs/metronome.md.
  const sentRolling = useRef<boolean | null>(null);
  useEffect(() => {
    const e = deck.engine;
    if (!e) return;
    const any = DECKS.some((d) => running[d]);
    if (sentRolling.current === any) return;
    sentRolling.current = any;
    if (!any) {
      e.transport("stop");
      return;
    }
    // From zero: the click's clip starts there and nothing else lives on this timeline.
    e.seek(0);
    e.transport("play");
  }, [running, deck.engine]);

  // The drag's own sends: a throttle, deliberately not a debounce — see docs/bpm.md.
  useEffect(() => {
    if (!dragging.current || warpTimer.current !== null) return;
    const wait = Math.max(0, LIVE_WARP_MS - (Date.now() - lastWarp.current));
    warpTimer.current = window.setTimeout(() => {
      warpTimer.current = null;
      lastWarp.current = Date.now();
      if (!worthARebuild(sentRef.current, temposRef.current)) return;
      sentRef.current = temposRef.current;
      commitRef.current();
    }, wait);
  }, [stretches]);
  useEffect(
    () => () => {
      if (warpTimer.current !== null) window.clearTimeout(warpTimer.current);
      if (settle.current !== null) window.clearTimeout(settle.current);
    },
    [],
  );

  // Let go of an optimistic value once the engine has caught up — one that never yields has stopped listening.
  useEffect(() => {
    setEq((current) => {
      let changed = false;
      const next: Record<string, number> = {};
      for (const [id, at] of Object.entries(current)) {
        if (engineAgrees(bindingFor(id), at, live)) changed = true;
        else next[id] = at;
      }
      return changed ? next : current;
    });
    setHeld((at) =>
      at !== undefined && engineAgrees(bindingFor("crossfade"), at, live)
        ? undefined
        : at,
    );
  }, [live, bindingFor]);

  // Lend the graph both of each tempo module's numbers, unconditionally — see docs/bpm.md.
  useEffect(() => {
    for (const p of offlinePublish(wiring.bindings, tempos, TEMPO_SOURCE_PARAM))
      deck.setModuleParam(p.module, p.param, p.value);
  }, [wiring, tempos, deck.setModuleParam]);

  /** The engine's `levels[]` are indexed by the DOCUMENT's track order — see docs/mix.md.
   *
   *  The metronome `withDecks` appends is not here and does not need to be: it goes on the END, so
   *  every compiled track keeps the index this list gives it. */
  const trackOrder = useMemo(
    () => (compiled?.tracks ?? []).map((t) => t.id),
    [compiled],
  );

  /** Where each channel fader was when an echo-out cut it — so letting go restores it, docs/fx.md. */
  const [heldLevel, setHeldLevel] = useState<Partial<Record<DeckId, number>>>(
    {},
  );
  // STATE and not a ref, though only this file reads it: the button lights off it, and a ref
  // written during a press re-renders nothing — the echo would engage with a dark button.
  const heldLevelRef = useRef(heldLevel);
  heldLevelRef.current = heldLevel;

  /** Move a control bound to a REAL plugin param. One message, per pixel. */
  const pushParam = useCallback(
    (control: string, value: number): boolean => {
      if (!deck.engine) return false;
      const b = bindingFor(control);
      if (!b || !hasPlugin(b, plugins) || !b.pluginId) return false;
      deck.engine.setPluginParam(b.pluginId, b.param, valueFor(b, value));
      // The SAME value to the second target: the opposition lives in the modules, not here.
      if (b.also?.pluginId && plugins.has(b.also.pluginId))
        deck.engine.setPluginParam(
          b.also.pluginId,
          b.also.param,
          valueFor({ ...b.also, control: b.control }, value),
        );
      return true;
    },
    [deck.engine, bindingFor, plugins],
  );

  /** Paint a knob and send it — the optimistic layer plus the one message, which is every knob's shape. */
  const turn = useCallback(
    (control: string, value: number) => {
      setEq((e) => ({ ...e, [control]: value }));
      pushParam(control, value);
    },
    [pushParam],
  );

  // What every knob is read and turned through (deckKnobs.ts).
  const rig = { bindingFor, eq, live, plugins, turn };

  const nudge = useCallback(
    (deckId: DeckId, bpm: number) => {
      dragging.current = true;
      // Moving a SLAVE's fader takes the lead away from the other deck: one hand, one tempo.
      if (master && master !== deckId) setMaster(null);
      setFaders((f) => nudgedTempos(f, deckId, bpm));
    },
    [master],
  );

  const release = useCallback(() => {
    dragging.current = false;
    lastWarp.current = Date.now();
    // Unconditional, unlike the drag's own sends: the value let go of must be true afterwards.
    sentRef.current = temposRef.current;
    commitRef.current();
  }, []);

  // The loop section, which owns its own state and reaches the platter the way `place` does.
  const looping = useDeckLoops({
    platters: (deckId) => plattersOf(deckId, loadsRef.current[deckId]),
    setParam: deck.engine
      ? (plugin, name, value) =>
          deck.engine?.setPluginParam(plugin, name, value)
      : null,
    tempoOf: (deckId) => temposRef.current[deckId],
    needle: (deckId) => needleRef.current(deckId),
    place: (deckId, source) => placeRef.current(deckId, source),
  });
  loopingRef.current = looping;

  return {
    ...looping,
    loads,
    tempos,
    master,
    mix,
    problems: wiring.problems,
    deskError,
    canAlign,
    clickDeck,
    clicking: click !== null,
    toggleMetronome: () => setWantsClick((on) => !on),

    eqOf: (deckId) =>
      Object.fromEntries(
        EQ_BANDS.map((b) => [b.id, knob(rig, deckId, b.id).value()]).filter(
          ([, v]) => v !== undefined,
        ),
      ),
    eqLive: (deckId) => EQ_BANDS.some((b) => knob(rig, deckId, b.id).live()),

    // The filter, the gain staging and the echo ride the same two rails as the EQ (deckKnobs.ts).
    filterOf: (deckId) => knob(rig, deckId, "filter").value(),
    filterLive: (deckId) => knob(rig, deckId, "filter").live(),
    trimOf: (deckId) => knob(rig, deckId, "trim").value(),
    trimLive: (deckId) => knob(rig, deckId, "trim").live(),
    levelOf: (deckId) => knob(rig, deckId, "level").value(),
    levelLive: (deckId) => knob(rig, deckId, "level").live(),
    echoOf: (deckId) => knob(rig, deckId, "echo").value(),
    echoLive: (deckId) => knob(rig, deckId, "echo").live(),

    // The STRIP's own track, read off the trim's address — `chain:module`, so the chain is the track.
    // The trim and not the fader on purpose: this meter is PRE-fader, which is what sets a trim.
    meterTrack: (deckId) =>
      bindingFor(`${deckId}.trim`)?.pluginId?.split(":")[0] ?? null,
    trackOrder,

    // The headphone send rides the same rails again — and unwired is an ordinary state here (docs/cue.md).
    cueWired: (deckId) => knob(rig, deckId, "cue").live(),
    // …plus the machine's half: a loaded send with nowhere to go would be a button that lit and lied.
    cueLive: (deckId) => {
      const x = bindingFor(`${deckId}.cue`);
      return !!x && hasPlugin(x, plugins) && leavesByItsOwnPair(x, compiled);
    },
    cueOn: (deckId) => (eq[`${deckId}.cue`] ?? 0) > 0.5,

    // Same two rails as the EQ, but each cut names its OWN module, so `stemLive` asks about any of the four.
    stemsOf: (deckId) =>
      Object.fromEntries(
        STEMS.map((s) => {
          const id = stemControl(deckId, s);
          return [s, shownValue(bindingFor(id), eq[id], live)];
        }).filter(([, v]) => v !== undefined),
      ),
    stemLive: (deckId) =>
      STEMS.some((s) => {
        const x = bindingFor(stemControl(deckId, s));
        return !!x && hasPlugin(x, plugins);
      }),
    // The FILE's half of the same question: the knobs are wired, but this record was never separated.
    stemsReady: (deckId) => !!loads[deckId]?.stems,

    mixText,
    playlistText,

    cuesOf,
    setCue,

    place: (deckId, source) => placeRef.current(deckId, source),
    // Signed seconds off where it is NOW — read through the deck's own needle, whichever way it plays.
    shove: (deckId, seconds) =>
      placeRef.current(deckId, needleRef.current(deckId) + seconds),
    sourceNow: (deckId) => needleRef.current(deckId),
    rawNeedle,
    drawnNeedle,
    running: (deckId) => !!running[deckId],
    canStartAlone: (deckId) => !!loadsRef.current[deckId],
    // Every record is on a platter now, so the only thing that cannot be scratched is an empty deck.
    canScratch: (deckId) => !!loadsRef.current[deckId],
    scratch,
    toggleDeck: (deckId) => {
      // An empty deck has no platter to start, and the transport is not one either.
      if (!loadsRef.current[deckId]) return;
      setStarted((s) => ({ ...s, [deckId]: !s[deckId] }));
    },

    jumpCue: (deckId, slot) => {
      const at = cueAt(deckId, slot);
      if (at == null) return;
      // A loop would wrap the needle straight back in, so the cue would be pressed and not heard.
      looping.loopOff(deckId);
      // The PLATTER moves, never the transport — which is why this leaves the other deck alone.
      placeRef.current(deckId, at);
    },

    putOn: (deckId, load) => {
      setDeskError(null);
      // Edges are seconds of the record that just left: on the new one they name nothing.
      looping.loopOff(deckId);
      // …and so do the stem knobs. A part's level is its PLATTER's `Gain`, and `deckFile` is part
      // of a plugin's identity, so a new record re-creates the platter at the declared unity — the
      // knob would go on drawing a cut nobody is applying. See apps/k7-daw-wasm/song-schema/docs/stems.md.
      setEq((e) => {
        const next = { ...e };
        for (const s of STEMS) delete next[stemControl(deckId, s)];
        return next;
      });
      const next: DeckLoads = { ...loadsRef.current, [deckId]: load };
      setLoads(next);
      commitRef.current(latest.current, next);
    },
    clearTempo: (deckId) => setFaders((f) => ({ ...f, [deckId]: undefined })),
    keylock: (deckId) => !!keylocks[deckId],
    toggleKeylock: (deckId) => {
      const next = {
        ...keylocksRef.current,
        [deckId]: !keylocksRef.current[deckId],
      };
      setKeylocks(next);
      // Re-sent inline for the reason `measured` is: the warp is a DOCUMENT change, and `latest` is a render late.
      const d = derived.current;
      commitRef.current(
        stretchTargets(
          d.wiring.bindings,
          withKeylock(syncedTempos(fadersRef.current, d.master), next),
          d.plugins,
        ),
      );
    },
    measured: (deckId, tempo) => {
      // A corrected tempo wins over the analysis, applied once so the fader, sync, the grid and the click read one number (docs/grid.md).
      const merged = {
        ...fadersRef.current,
        [deckId]: corrected(tempo, loadsRef.current[deckId]?.bpm),
      };
      setFaders(merged);
      // Re-sent so the OTHER deck's stretch survives this load — mapped inline, `stretches` is a render late.
      const d = derived.current;
      commitRef.current(
        stretchTargets(
          d.wiring.bindings,
          syncedTempos(merged, d.master),
          d.plugins,
        ),
      );
    },

    /** What a correction said about the record on this deck, for this session — docs/grid.md. */
    gridOf: (deckId) => ({ bpm: loadsRef.current[deckId]?.bpm }),
    keyOf: (deckId) => loadsRef.current[deckId]?.key ?? "",

    /** Take a corrected tempo for this session: it moves what PLAYS, and the record it is playing. */
    correctTempo: (deckId, bpm) => {
      const load = loadsRef.current[deckId];
      if (!load || !(bpm > 0)) return;
      // The load carries it too: a re-send, or a second correction, must not read the stale one.
      const loads: DeckLoads = {
        ...loadsRef.current,
        [deckId]: { ...load, bpm },
      };
      setLoads(loads);
      const t = fadersRef.current[deckId];
      if (!t) return;
      const merged = { ...fadersRef.current, [deckId]: corrected(t, bpm) };
      setFaders(merged);
      const d = derived.current;
      commitRef.current(
        stretchTargets(
          d.wiring.bindings,
          syncedTempos(merged, d.master),
          d.plugins,
        ),
        loads,
      );
    },

    nudge,
    release,
    toggleSync: (deckId) => {
      const next = master === deckId ? null : deckId;
      setMaster(next);
      const d = derived.current;
      commitRef.current(
        stretchTargets(
          d.wiring.bindings,
          syncedTempos(fadersRef.current, next),
          d.plugins,
        ),
      );
      // A PLATTER has no clip to delay, so its beats are put together by SEEKING — after the tempos.
      const lead = next && temposRef.current[next];
      if (!next || !lead) return;
      for (const slave of DECKS) {
        const behind = temposRef.current[slave];
        if (slave === next || !behind || !loadsRef.current[slave]) continue;
        const to = alignSeek(lead, behind, {
          master: needleRef.current(next),
          slave: needleRef.current(slave),
        });
        // Null is a deck whose grid nobody could measure — the tempo still matched, docs/bpm.md.
        if (to !== null) placeRef.current(slave, to);
      }
    },
    crossfade: (value) => {
      setHeld(value);
      if (!deck.engine) return;
      // THE DECLARED PATH: `views/mix.k7x` says this fader is the crossfade module's `Mix`.
      if (pushParam("crossfade", value)) return;
      // …and the stand-in, before the compile lands: no crossfade module, so the two decks' levels move.
      if (!compiled) {
        for (const { id, db } of crossfadeLevels(value))
          deck.engine.setPluginParam(id, "Volume", db);
        return;
      }
      // Compiled but bound to no loaded plugin — the stand-in's levels are not in THIS document.
      setDeskError(m["desk.xfadeUnbound"]({ file: MIX_VIEW_FILE }));
    },
    turnEq: (deckId, band, dB) => knob(rig, deckId, band).turn(dB),
    turnFilter: (deckId, value) => knob(rig, deckId, "filter").turn(value),
    turnTrim: (deckId, dB) => knob(rig, deckId, "trim").turn(dB),
    turnLevel: (deckId, dB) => knob(rig, deckId, "level").turn(dB),
    turnEcho: (deckId, wet) => knob(rig, deckId, "echo").turn(wet),

    // A CENSOR is a scratch the desk performs: the record runs backwards while the button is held,
    // and letting go hands it back to whatever it was doing. No module, no binding — docs/fx.md.
    censor: (deckId, on) => send(deckId, on ? CENSOR_RATE : null),
    canCensor: (deckId) => !!loadsRef.current[deckId],

    // …and an ECHO-OUT is a MACRO over two of the desk's own controls: the echo full, the channel
    // shut. It composes what a hand could do rather than binding a param of its own — docs/fx.md.
    echoOut: (deckId, on) => {
      if (!knob(rig, deckId, "echo").live()) return;
      const level = `${deckId}.level`;
      // Ignored rather than re-armed: a second press while held would record the FLOOR as the
      // level to come back to, and letting go would leave the channel shut.
      if (on === (heldLevelRef.current[deckId] !== undefined)) return;
      if (on) {
        // Where the fader WAS, so letting go puts it back — not the control's home, which would
        // silently re-open a channel somebody had deliberately left down.
        const was = shownValue(bindingFor(level), eq[level], live) ?? 0;
        setHeldLevel((h) => ({ ...h, [deckId]: was }));
        turn(`${deckId}.echo`, ECHO_RANGE[1]);
        turn(level, LEVEL_DB[0]);
        return;
      }
      turn(`${deckId}.echo`, ECHO_RANGE[0]);
      turn(level, heldLevelRef.current[deckId] ?? 0);
      setHeldLevel((h) => ({ ...h, [deckId]: undefined }));
    },
    echoingOut: (deckId) => heldLevel[deckId] !== undefined,
    turnStem: (deckId, stem, cut) => {
      const id = stemControl(deckId, stem);
      setEq((e) => ({ ...e, [id]: cut }));
      pushParam(id, cut);
    },
    toggleCue: (deckId) => {
      const id = `${deckId}.cue`;
      // A send's gain, 0 or 1 — the button holds no state of its own, it reads the value it wrote.
      const next = (eq[id] ?? 0) > 0.5 ? 0 : 1;
      setEq((e) => ({ ...e, [id]: next }));
      // Unwired is not an error here: a machine with one output pair has no headphone bus to open.
      pushParam(id, next);
    },

    fromGraph: (module, name, value) => {
      const b = controlDriving(wiring.bindings, module, name);
      if (!b) return;
      nudge(b.control.id.split(".")[0] as DeckId, value);
      // The graph reports no release, so the settle timer lands the exact value the knob was let go on.
      if (settle.current !== null) window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => {
        settle.current = null;
        release();
      }, GRAPH_SETTLE_MS);
    },
  };
}
