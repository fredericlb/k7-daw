// LoudnessReadout — the master's loudness beside its meter: the run's integrated LUFS, short-term until one exists.
// A LEAF on the engine store like MasterMeter, and drawn only once the engine sends a reading (docs/masterMeter.md).

import { useEngineState } from "@studio/engine-browser/store";
import { cn } from "@studio/ui/lib/utils";
import { m } from "../paraglide/messages.js";

/** Where streaming services normalise a song, in LUFS. */
const STREAMING_LUFS = -14;
/** How far over that the readout turns hot: a turned-down master loses its peaks for nothing. */
const HOT_MARGIN_LU = 1;

function shown(v: number | null | undefined): string {
  return v == null ? m["meter.lufsNone"]() : v.toFixed(1);
}

export function LoudnessReadout({ className }: { className?: string }) {
  const momentary = useEngineState((s) => s.loudness?.momentary ?? null);
  const short = useEngineState((s) => s.loudness?.shortTerm ?? null);
  const integrated = useEngineState((s) => s.loudness?.integrated ?? null);
  const has = useEngineState((s) => s.loudness != null);
  if (!has) return null;
  const value = integrated ?? short;
  const hot = integrated != null && integrated > STREAMING_LUFS + HOT_MARGIN_LU;
  const title =
    m["meter.lufsTitle"]({
      integrated: shown(integrated),
      short: shown(short),
      momentary: shown(momentary),
      target: STREAMING_LUFS,
    }) + (hot ? ` — ${m["meter.lufsHot"]({ target: STREAMING_LUFS })}` : "");
  return (
    <span
      title={title}
      className={cn(
        "shrink-0 font-mono text-[11px] tabular-nums leading-none",
        hot ? "text-meter-hot" : "text-fg-2",
        className,
      )}
    >
      {shown(value)} {m["meter.lufs"]()}
    </span>
  );
}
