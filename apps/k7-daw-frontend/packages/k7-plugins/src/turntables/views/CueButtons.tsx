// CueButtons.tsx — a deck's eight hot cues. A short press JUMPS to one, a long press SETS it
// at the moment the finger landed. See ../../docs/cues.md.

import { formatClock } from "@studio/ui-timeline/ticks";
import { useEffect, useRef, useState } from "react";
import { m } from "../../paraglide/messages.js";
import { CUE_COLOURS } from "../deckVocabulary";

/** How long a press has to last to mean "record this" rather than "go there". */
const HOLD_MS = 1000;

/** One cue button — the timer decides WHICH gesture happened, never where. See ../../docs/cues.md. */
function Cue({
  slot,
  at,
  onJump,
  onSet,
  now,
  disabled,
  height,
}: {
  slot: number;
  /** The key's height, from the deck's layout: 44 px for a finger. */
  height: number;
  /** Where this cue is, in SOURCE seconds, or null for an empty button. */
  at: number | null;
  onJump: () => void;
  /** The press outlasted `HOLD_MS` — record the position it was given, from when it began. */
  onSet: (sourceSeconds: number) => void;
  /** Where this deck's NEEDLE is, in seconds of its record. Called on the way down, never after. */
  now: () => number;
  /** No song on this deck. Drawn anyway — see `CueButtons`. */
  disabled: boolean;
}) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  // Captured on `pointerdown` and read a second later, so the cue lands where the finger did.
  const began = useRef(0);
  const [holding, setHolding] = useState(false);
  const colour = CUE_COLOURS[slot % CUE_COLOURS.length];

  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  useEffect(() => clear, []);

  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fired.current = false;
    began.current = now();
    setHolding(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      fired.current = true; // the release must NOT also jump
      setHolding(false);
      onSet(began.current);
    }, HOLD_MS);
  };
  const up = () => {
    const wasHold = fired.current;
    clear();
    // A short press on an EMPTY button does nothing, rather than jumping to zero.
    if (!wasHold && at !== null) onJump();
  };

  return (
    <button
      type="button"
      disabled={disabled}
      // An empty pad is the quietest thing on the desk, a set one is lit in its series colour with dark type (6:1 on every hue).
      className={`min-w-0 rounded-md border font-mono text-[10px] tabular-nums transition-transform ${
        holding ? "scale-95" : ""
      } ${disabled ? "opacity-40" : ""} ${
        at === null
          ? "border-neon/35 border-dashed bg-transparent text-fg-2"
          : "font-bold text-neon-ink"
      }`}
      style={
        at === null
          ? { height }
          : {
              height,
              background: colour,
              borderColor: colour,
              boxShadow: `0 0 12px ${colour}`,
            }
      }
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={clear}
      onLostPointerCapture={clear}
      // A cue is a gesture: the browser's long-press menu would land in the middle of setting one.
      onContextMenu={(e) => e.preventDefault()}
      title={
        disabled
          ? m["cue.noSong"]({ n: slot + 1 })
          : at === null
            ? m["cue.free"]({ n: slot + 1 })
            : m["cue.set"]({ n: slot + 1, at: formatClock(Math.max(0, at)) })
      }
    >
      {slot + 1}
    </button>
  );
}

/** A deck's eight cues, drawn on an EMPTY deck too — greyed says "not yet". See ../../docs/cues.md. */
export function CueButtons({
  markers,
  onJump,
  onSet,
  now,
  disabled,
  columns = 8,
  height = 28,
}: {
  /** How many keys share a row, and how tall one is — the deck's layout. */
  columns?: number;
  height?: number;
  /** Eight slots, positional. `null` — or a missing tail — is an empty button. */
  markers: readonly (number | null)[];
  onJump: (slot: number) => void;
  onSet: (slot: number, transportSeconds: number) => void;
  /** Where the transport is, right now — see `Cue`. */
  now: () => number;
  /** No song on this deck: the row is drawn, and refuses both gestures. */
  disabled: boolean;
}) {
  return (
    <div
      className="grid w-full shrink-0 gap-1"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {CUE_COLOURS.map((_, i) => (
        <Cue
          // biome-ignore lint/suspicious/noArrayIndexKey: the slot IS the identity — a cue button is a fixed position on a desk, never a row that reorders.
          key={i}
          slot={i}
          at={markers[i] ?? null}
          onJump={() => onJump(i)}
          onSet={(seconds) => onSet(i, seconds)}
          now={now}
          disabled={disabled}
          height={height}
        />
      ))}
    </div>
  );
}
