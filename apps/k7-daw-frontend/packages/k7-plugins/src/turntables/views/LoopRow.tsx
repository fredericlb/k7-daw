// LoopRow.tsx — a deck's loop section: beat jump, manual in/out, three lengths, halve/double and
// the roll. One row under the cues. See ../../docs/loop.md.

import { LOOP_BEATS } from "@studio/k7-wasm/desk";
import { ChevronLeft, ChevronRight, RotateCcw } from "@studio/ui/icons";
import type { ReactNode } from "react";
import { m } from "../../paraglide/messages.js";
import { LIT, UNLIT } from "./neon";

/** How a length reads on a button: `16`, and `1/2` rather than `0.5` once ÷2 has been past one. */
export function lengthLabel(beats: number): string {
  if (beats >= 1) return String(beats);
  const over = Math.round(1 / beats);
  return `1/${over}`;
}

/** One button. Small, flat and monospaced — the row is read as a strip, not as ten widgets. */
function Key({
  label,
  title,
  on,
  disabled,
  onClick,
  onHold,
  height,
}: {
  /** The key's height, from the deck's layout: 44 px for a finger. */
  height: number;
  label: ReactNode;
  title: string;
  on?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  /** Held rather than clicked — the roll, which is a gesture and not a state. */
  onHold?: (down: boolean) => void;
}) {
  const held = onHold
    ? {
        onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          onHold(true);
        },
        onPointerUp: () => onHold(false),
        onPointerCancel: () => onHold(false),
        onLostPointerCapture: () => onHold(false),
      }
    : { onClick };
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      className={`min-w-0 rounded-md border font-mono text-[10px] tabular-nums transition-colors ${
        disabled ? "opacity-40" : ""
      } ${on ? LIT : UNLIT}`}
      style={{ height }}
      // A roll is a gesture: the browser's long-press menu would land in the middle of one.
      onContextMenu={(e) => e.preventDefault()}
      {...held}
    >
      {label}
    </button>
  );
}

/** A deck's loop row, drawn on an empty deck too — greyed says "not yet", as the cues do. */
export function LoopRow({
  beats,
  rolling,
  pending,
  step,
  disabled,
  onJump,
  onIn,
  onOut,
  onLength,
  onResize,
  onRoll,
  columns = 11,
  height = 24,
}: {
  /** How many keys share a row, and how tall one is — the deck's layout. */
  columns?: number;
  height?: number;
  /** The running loop's length, or null when nothing loops. */
  beats: number | null;
  /** …and whether it is a ROLL, which the length buttons must not claim as theirs. */
  rolling: boolean;
  /** A manual IN with no OUT yet. */
  pending: boolean;
  /** What ◀ ▶ and the roll move by — the last length anybody asked for. */
  step: number;
  /** No record, or no measured tempo: a loop is a length in BEATS and there are none. */
  disabled: boolean;
  onJump: (beats: number) => void;
  onIn: () => void;
  onOut: () => void;
  onLength: (beats: number) => void;
  onResize: (factor: number) => void;
  onRoll: (down: boolean) => void;
}) {
  const jump = lengthLabel(step);
  return (
    <div
      className="grid w-full shrink-0 gap-1"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      <Key
        height={height}
        label={<ChevronLeft className="size-3" />}
        title={m["loop.back"]({ beats: jump })}
        disabled={disabled}
        onClick={() => onJump(-step)}
      />
      <Key
        height={height}
        label={<ChevronRight className="size-3" />}
        title={m["loop.forward"]({ beats: jump })}
        disabled={disabled}
        onClick={() => onJump(step)}
      />
      <Key
        height={height}
        label="IN"
        title={m["loop.in"]()}
        on={pending}
        disabled={disabled}
        onClick={onIn}
      />
      <Key
        height={height}
        label="OUT"
        title={pending ? m["loop.out"]() : m["loop.outFirst"]()}
        disabled={disabled || !pending}
        onClick={onOut}
      />
      {LOOP_BEATS.map((n) => (
        <Key
          height={height}
          key={n}
          label={String(n)}
          title={m["loop.length"]({ beats: n })}
          // A ROLL lights nothing here: it is held, and its button is the one that says so.
          on={!rolling && beats === n}
          disabled={disabled}
          onClick={() => onLength(n)}
        />
      ))}
      <Key
        height={height}
        label="÷2"
        title={m["loop.half"]()}
        disabled={disabled || beats === null}
        onClick={() => onResize(0.5)}
      />
      {/* Between the two that change it, as a mixer reads: ÷2 can leave a length no button lights. */}
      <span
        title={
          beats === null
            ? m["loop.next"]({ beats: jump })
            : m["loop.running"]({ beats: lengthLabel(beats) })
        }
        className={`flex min-w-0 items-center justify-center rounded-md font-mono text-[10px] tabular-nums ${
          beats === null ? "text-fg-3" : "bg-neon/15 font-bold text-neon"
        }`}
        style={{ height }}
      >
        {lengthLabel(beats ?? step)}
      </span>
      <Key
        height={height}
        label="×2"
        title={m["loop.double"]()}
        disabled={disabled || beats === null}
        onClick={() => onResize(2)}
      />
      <Key
        height={height}
        label={<RotateCcw className="size-3" />}
        title={m["loop.roll"]({ beats: jump })}
        on={rolling}
        disabled={disabled}
        onHold={onRoll}
      />
    </div>
  );
}
