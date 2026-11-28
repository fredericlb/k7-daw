// MixView.tsx — the desk: two decks facing each other, each with its tempo on the outer edge
// and its channel strip on the inner one, and the crossfader in the gap between them. What
// plays comes from the playlist the desk's surface names, chosen at the record itself. See ../../docs/mix.md.
// A deck's column is `MixDeck.tsx` over `DeckSide.tsx`, its buttons `DeckButtons.tsx`; what is left is
// the state both columns share (waveforms, the browser, the set list).
// It DRAWS the decks and owns nothing about them: the document is `useDeckSet`, held by Studio,
// because this view is unmounted the moment somebody opens the graph and a set outlives that.

import { PLAYLISTS_DIR } from "@studio/k7-wasm/consts";
import { beatPhase, loopSpan } from "@studio/k7-wasm/desk";
import { playlistPathOf } from "@studio/k7-wasm/schema";
import { Card } from "@studio/ui/card";
import type { RecordDrag } from "@studio/ui/record-drag";
import { useTwoFingerScroll } from "@studio/ui-timeline/twoFingers";
import { useCallback, useEffect, useRef, useState } from "react";
import { CodeText } from "../../CodeText";
import { m } from "../../paraglide/messages.js";
import type { DeckId, DeckTempo } from "../deckVocabulary";
import { deskLayout, recordRow } from "../deskLayout";
import { centreWidth, deskMode, STACK_UNDER } from "../deskRoom";
import type { Deck } from "../engine";
import { MIX_VIEW_FILE } from "../mixView";
import { NO_PREWARM, type Prewarm, prewarmSet } from "../prewarm";
import { recordPath, service } from "../service";
import {
  entryForDrag,
  NO_PLAYLIST,
  resolveSet,
  type SetEntry,
  type SetList,
} from "../setList";
import type { DeckSet } from "../useDeckSet";
import { useComfy, useContentSize } from "../useDeskRoom";
import { Crossfader } from "./Crossfader";
import type { Wave } from "./DeckSide";
import { DeskBar } from "./DeskBar";
import { type DeskTab, DeskTabs } from "./DeskTabs";
import { InSightContext, useWatchSight } from "./inSight";
import { MixDeck } from "./MixDeck";
import { MixerColumn } from "./MixerColumn";
import { SongBrowser } from "./SongBrowser";

/** The previous span while start and end are unchanged — identity is what an effect compares. */
function useSteadySpan(
  span: { start: number; end: number } | null,
): { start: number; end: number } | null {
  const kept = useRef(span);
  if (kept.current?.start !== span?.start || kept.current?.end !== span?.end)
    kept.current = span;
  return kept.current;
}

export function MixView({
  deck,
  set: decks,
  playlist,
  file,
}: {
  /** The engine link, held by the host so every view shares one. */
  deck: Deck;
  /** The playlist this surface declares, by name — for the messages that must say WHICH file is wrong. */
  playlist?: string;
  /** The surface's own file, so "add a `playlist:` line" can name where. */
  file: string;
  /** The decks as a document — everything this view shows and every gesture it forwards. */
  set: DeckSet;
}) {
  // Kept the same object while its edges hold: a fresh one per render would restart the waveform's loop.
  const spanA = useSteadySpan(
    loopSpan(decks.loopOf("deckA"), decks.tempos.deckA),
  );
  const spanB = useSteadySpan(
    loopSpan(decks.loopOf("deckB"), decks.tempos.deckB),
  );
  const [root, setRoot] = useState<string | null>(null);
  const [set, setSet] = useState<SetList | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Per deck. Three states rather than a nullable envelope: "computing" and "never" are two sentences.
  const [waves, setWaves] = useState<Partial<Record<DeckId, Wave>>>({});
  /** Which deck's song browser is open, if any — one dialog, told which deck it is for. */
  const [browsing, setBrowsing] = useState<DeckId | null>(null);
  // Which load each deck's waveform answers: a slow analysis of the OUTGOING record must not set the incoming one's tempo.
  const waveFor = useRef<Partial<Record<DeckId, number>>>({});
  // Whether the desk is on screen, for the meters and the records to go still while it is hidden (inSight.ts).
  const rootRef = useRef<HTMLDivElement>(null);
  const inSight = useWatchSight(rootRef);
  const refresh = useCallback(async () => {
    try {
      const [at, files] = await Promise.all([service.root(), service.files()]);
      setRoot(at);
      // TWO sources, and the PLAYLIST decides what is drawn — see ../../docs/setList.md.
      setSet(
        decks.playlistText === undefined
          ? NO_PLAYLIST
          : resolveSet(decks.playlistText, files),
      );
      setError(null);
    } catch (e) {
      setSet(null);
      setError(m["mix.noFileService"]() + ` (${(e as Error).message})`);
    }
  }, [decks.playlistText]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Analyse the set list before anybody reaches for it — ../../docs/prewarm.md. */
  const [warm, setWarm] = useState<Prewarm>(NO_PREWARM);
  useEffect(() => {
    if (!set?.entries.length) return;
    // Every record the playlist NAMES and the workspace holds; the rest have nothing to analyse.
    const paths = set.entries
      .map((s) => s.file)
      .filter((p): p is string => !!p);
    let alive = true;
    void prewarmSet(paths, service.envelope, () => alive, setWarm);
    // A second playlist, or a closed desk: the walk stops between records rather than at the end.
    return () => {
      alive = false;
    };
  }, [set]);

  /** A line dropped from the playlist panel — resolved against THIS surface's set list, or refused by name. */
  const dropped = (deckId: DeckId, drag: RecordDrag) => {
    const row = entryForDrag(set?.entries ?? [], drag);
    // A panel may show another playlist than the one the surface names; saying so beats a dead drop.
    if (!row) return setError(m["mix.notInPlaylist"]({ song: drag.record }));
    load(deckId, row);
  };

  /** Put a record on a deck: it PLAYS at once, and the analysis lands separately, when it lands. */
  const load = (deckId: DeckId, s: SetEntry) => {
    const rel = s.file;
    if (!deck.engine || !root || !rel) return;
    setError(null);
    decks.putOn(deckId, {
      path: recordPath(root, rel),
      title: s.name,
      artist: s.artist,
      id: s.id,
      // Whether its four stems are beside it — it decides whether the stem lanes are filled.
      stems: s.stems,
    });

    setWaves((w) => ({ ...w, [deckId]: { k: "loading" } }));
    // A new record starts at ITS own tempo, whatever the outgoing one was doing.
    decks.clearTempo(deckId);
    const token = (waveFor.current[deckId] ?? 0) + 1;
    waveFor.current[deckId] = token;
    const current = () => waveFor.current[deckId] === token;
    void service
      .envelope(rel)
      .then((env) => {
        if (!current()) return;
        setWaves((w) => ({ ...w, [deckId]: { k: "ready", env } }));
        // The tempo arrives WITH the waveform — the sidecar carries both.
        const grid = beatPhase(env.transients, env.bpm);
        const t: DeckTempo = {
          natural: env.bpm,
          seconds: env.seconds,
          target: env.bpm,
          // Where the beat grid starts, carried ONLY when the onsets really said so — ../../docs/bpm.md.
          ...(grid.confident ? { phase: grid.phase } : {}),
        };
        decks.measured(deckId, t);
      })
      // No error card: the record plays regardless, but the REASON goes into the strip to be acted on.
      .catch((e: Error) => {
        if (current())
          setWaves((w) => ({ ...w, [deckId]: { k: "none", why: e.message } }));
      });
  };

  const { master, mix } = decks;

  const ready = deck.phase.k === "ready";

  /** What each deck draws, decided by the room measured: the desk's width and the decks row's height — docs/turntables/deskLayout.md. */
  const deckRow = useRef<HTMLDivElement>(null);
  const comfy = useComfy();
  const { width } = useContentSize(rootRef);
  const mode = deskMode(width);
  const [tab, setTab] = useState<DeskTab>("A");
  // Two fingers scroll the decks: one finger on the desk is always a control.
  useTwoFingerScroll(deckRow, [mode]);
  // The stem block only costs height when there is no record for it to sit beside — docs/turntables/deskLayout.md.
  const stemLive = decks.stemLive("deckA") || decks.stemLive("deckB");
  // …and the echo costs the STRIP a row, on the same "either deck wires one" rule.
  const echoLive = decks.echoLive("deckA") || decks.echoLive("deckB");
  // The row's own padding and a deck's frame come off the height: 32 facing, 16 tabbed, and 14 of frame.
  const rowHeight = useContentSize(deckRow, mode).height;
  const layout = deskLayout(
    rowHeight - (mode === "duo" ? 32 : 16) - 14,
    stemLive,
    echoLive,
    {
      centre: centreWidth(width, mode),
      comfy,
      stacked: mode === "tabs" && width < STACK_UNDER,
    },
  );
  /** How tall a deck's TOP row is, which the crossfader restates to land on the waveform's line. */
  const head = recordRow(layout, stemLive);

  const deckColumn = (id: DeckId) => (
    <MixDeck
      id={id}
      decks={decks}
      layout={layout}
      wave={waves[id]}
      driven={master === (id === "deckA" ? "deckB" : "deckA")}
      canCorrect
      onCorrect={decks.correctTempo}
      onPick={() => setBrowsing(id)}
      onDropSong={(d) => dropped(id, d)}
      loopSpan={id === "deckA" ? spanA : spanB}
    />
  );
  const mixer = (alone: boolean) => (
    <MixerColumn
      alone={alone}
      mix={mix}
      quantise={decks.quantise}
      onQuantise={decks.toggleQuantise}
      layout={layout}
      head={head}
      ready={ready}
      levels={{
        deckA: decks.levelOf("deckA") ?? 0,
        deckB: decks.levelOf("deckB") ?? 0,
      }}
      levelLive={{
        deckA: decks.levelLive("deckA"),
        deckB: decks.levelLive("deckB"),
      }}
      meterTracks={{
        deckA: decks.meterTrack("deckA"),
        deckB: decks.meterTrack("deckB"),
      }}
      trackOrder={decks.trackOrder}
      onLevel={(deckId, dB) => decks.turnLevel(deckId, dB)}
      onChange={decks.crossfade}
    />
  );

  return (
    <InSightContext.Provider value={inSight}>
      <div
        ref={rootRef}
        data-testid="turntables-desk"
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      >
        {/* Anything wrong, across the top: there is no middle column to put it in. */}
        {error ||
        decks.deskError ||
        set?.issues.length ||
        decks.problems.length ? (
          <div className="flex shrink-0 flex-col gap-2 px-4 pt-4">
            {/* This view's own trouble and the DESK's, one card each: they are different things to go and fix. */}
            {error ? (
              <Card className="p-3 text-sm text-error">{error}</Card>
            ) : null}
            {decks.deskError ? (
              <Card className="p-3 text-sm text-error">{decks.deskError}</Card>
            ) : null}
            {/* A set list that will not read is the project's problem, so it is reported apart and names its file. */}
            {set?.issues.length ? (
              <Card className="p-3 text-sm text-error">
                <div className="font-semibold">
                  {playlist ? playlistPathOf(playlist) : PLAYLISTS_DIR}
                </div>
                {set.issues.map((i) => (
                  <div key={i} className="font-mono text-xs">
                    {i}
                  </div>
                ))}
              </Card>
            ) : null}
            {/* Not an error but a desk pointed at no set list, said with the one line that fixes it. */}
            {set?.absent ? (
              <Card className="p-3 text-sm text-fg-2">
                <CodeText text={m["mix.noPlaylist"]({ file })} />
              </Card>
            ) : null}
            {/* A binding naming something the project has not got, reported by CONTROL: that is what looks broken. */}
            {decks.problems.length ? (
              <Card className="p-3 text-sm text-error">
                <div className="font-semibold">{MIX_VIEW_FILE}</div>
                {decks.problems.map((p) => (
                  <div key={p.control} className="font-mono text-xs">
                    {p.control} : {p.message}
                  </div>
                ))}
              </Card>
            ) : null}
          </div>
        ) : null}

        {/* The two decks facing each other, or one at a time under tabs where they would overlap. */}
        {mode === "duo" ? (
          <div ref={deckRow} className="min-h-0 flex-1 overflow-y-auto">
            {/* Between the two decks, where a hand crosses from one to the other: the channel faders over the crossfader (docs/turntables/mix.md). */}
            <div className="flex min-h-full gap-4 p-4">
              {deckColumn("deckA")}
              {mixer(false)}
              {deckColumn("deckB")}
            </div>
          </div>
        ) : (
          <DeskTabs
            tab={tab}
            onTab={setTab}
            scroll={deckRow}
            crossfader={
              <Crossfader
                mix={mix}
                ready={ready}
                comfy={comfy}
                onChange={decks.crossfade}
              />
            }
            panels={{
              A: deckColumn("deckA"),
              B: deckColumn("deckB"),
              mixer: mixer(true),
            }}
          />
        )}

        {/* One browser, told which deck it is for: two dialogs would be two states able to disagree. */}
        <SongBrowser
          side={browsing === "deckB" ? "B" : "A"}
          songs={set?.entries ?? []}
          open={browsing !== null}
          onOpenChange={(o) => setBrowsing(o ? browsing : null)}
          onPick={(song) => browsing && load(browsing, song)}
        />

        <DeskBar
          decks={decks}
          ready={ready}
          warm={warm}
          onRefresh={() => void refresh()}
          only={mode === "tabs" && tab !== "mixer" ? tab : null}
        />
      </div>
    </InSightContext.Provider>
  );
}
