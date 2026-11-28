// useCues.ts — the cue sheet: mix.k7x as TEXT, since a cue edits it in place and keeps its comments,
// read by ref and written one at a time. A sheet this desk has not read is never written: the whole
// file would go with it (docs/cues.md).

import { editMix, mixCues } from "@studio/k7-wasm/text";
import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import { m } from "../paraglide/messages.js";
import type { DeckId, DeckLoads } from "./deckVocabulary";
import { latestWins } from "./latestWins";
import { MIX_FILE, writeMixText } from "./mixView";

export function useCues(
  project: string,
  loads: DeckLoads,
  loadsRef: RefObject<DeckLoads>,
  setDeskError: (error: string | null) => void,
) {
  const [mixText, setMixText] = useState("");
  // Whether this project's sheet was ever read — the guard on writing one.
  const mixReadFor = useRef<string | null>(null);
  /** What a read of the sheet answered, and for which project; null when it answered nothing. */
  const cueSheetRead = useCallback((text: string, from: string | null) => {
    setMixText(text);
    mixReadFor.current = from;
  }, []);
  // Every song's cues, by ref — re-read from the text, so the file stays the one place a cue lives.
  const cues = useMemo(() => mixCues(mixText).markers, [mixText]);
  // A cue is written a second after the press, so the text it edits must be the one on disk NOW.
  const mixRef = useRef(mixText);
  mixRef.current = mixText;
  // The cue sheet, written one at a time and the newest of each project winning (latestWins.ts).
  const [writeCues] = useState(() =>
    latestWins(
      (w: { project: string; text: string }) => writeMixText(w.project, w.text),
      // Said out loud: the button has already gone coloured, so a silent failure would lose the cue.
      (e) =>
        setDeskError(m["desk.cueFailed"]({ file: MIX_FILE, error: e.message })),
      (w) => w.project,
    ),
  );

  /** This deck's eight cue slots, positional. */
  const cuesOf = (deckId: DeckId): (number | null)[] => {
    const id = loads[deckId]?.id;
    return id ? (cues[id] ?? []) : [];
  };

  /** The second a slot of the loaded record holds, off the record as it is NOW. */
  const cueAt = (deckId: DeckId, slot: number) => {
    const id = loadsRef.current[deckId]?.id;
    return id ? cues[id]?.[slot] : null;
  };

  const setCue = (deckId: DeckId, slot: number, at: number) => {
    const load = loadsRef.current[deckId];
    if (!load) return;
    if (mixReadFor.current !== project) {
      setDeskError(m["desk.mixUnread"]({ file: MIX_FILE }));
      return;
    }
    const ref = load.id;
    const next = [...(cues[ref] ?? [])];
    while (next.length <= slot) next.push(null);
    next[slot] = at;

    // The text on disk is edited, never reprinted from a parse — its comments are the worked example.
    const text = editMix(mixRef.current, [
      { op: "withMarkers", ref, markers: next },
    ]).text;
    // Ahead of the render, so a second cue before it edits this text and not the one it replaces.
    mixRef.current = text;
    setMixText(text);
    writeCues({ project, text });
  };

  return { mixText, cueSheetRead, cuesOf, setCue, cueAt };
}
