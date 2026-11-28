// Crossfader.tsx — the blend between the two decks: a drawn crossfader over a native range, a letter in
// each deck's colour at its ends, and a notch at the centre. Drawn in the mixer column when the decks face
// each other, and above the deck tabs when they do not. See ../../../docs/turntables/mix.md.

import { Slider } from "@studio/ui/slider";
import { m } from "../../paraglide/messages.js";
import { CROSSFADER_INPUT, RAIL_H } from "./faderStyles";

export function Crossfader({
  mix,
  ready,
  comfy,
  onChange,
}: {
  mix: number;
  ready: boolean;
  /** A finger's desk: the range is 44 px tall. */
  comfy: boolean;
  onChange: (mix: number) => void;
}) {
  return (
    <div className={`flex w-full items-center gap-2 ${comfy ? "h-11" : "h-7"}`}>
      <span
        data-deck="a"
        className="w-3 shrink-0 text-center font-bold text-neon text-xs"
      >
        A
      </span>
      {/* A notch at the centre: the one place worth finding blind. */}
      <div
        className={`relative min-w-0 flex-1 ${comfy ? "h-11" : "h-5"} ${ready ? "" : "opacity-40"}`}
      >
        <span aria-hidden="true" className={RAIL_H} />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 h-4 w-px -translate-x-1/2 -translate-y-1/2 bg-fg-1/60"
        />
        <Slider
          min={0}
          max={1}
          step={0.01}
          value={mix}
          onValueChange={onChange}
          disabled={!ready}
          className={`${CROSSFADER_INPUT} ${comfy ? "h-11" : ""}`}
          label={m["xfade.aria"]()}
        />
      </div>
      <span
        data-deck="b"
        className="w-3 shrink-0 text-center font-bold text-neon text-xs"
      >
        B
      </span>
    </div>
  );
}
