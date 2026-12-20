// PresetButton.tsx — the header's second line: the node's ENGINE, when it has a choice, then its PRESET.
// Only the buttons: what each opens the HOST draws — the engine chooser for the first, called with the
// engines, and the presets' list for the second, called without — since what a preset is, where it is
// kept and which engines exist are the host's. The preset's LEAST width is set; it grows into the line.
// See apps/k7-daw-wasm/song/docs/userPresets.md and apps/k7-daw-wasm/song/docs/engines.md.

import { ChevronDown, ChevronLeft, ChevronRight } from "@studio/ui/icons";
import { type ChainsLabels, ENGLISH_CHAINS_LABELS } from "./labels";

/** The engines a node can run as, and which it does — handed to the host's popup with the click. */
export interface NodeEngines {
  names: string[];
  current: string;
  /** The module ref the node uses, so the host can show what its catalogue says of each engine. */
  uses?: string;
}

/** The preset button's least width: room for a short preset name and the arrow. */
const PRESET_BUTTON_W = 70;

export function PresetButton({
  module,
  current,
  engines,
  onPresets,
  onStep,
  l = ENGLISH_CHAINS_LABELS,
}: {
  /** The words, handed down by the card: the button is called as a function in tests, so it reads no context. */
  l?: ChainsLabels;
  module: string;
  /** The preset last loaded on this node in this session, if any. */
  current?: string;
  /** Present only when the module runs as more than one engine and the host can switch them. */
  engines?: NodeEngines;
  /** With `engines`, the engine button was pressed; without, the preset one. */
  onPresets: (
    module: string,
    x: number,
    y: number,
    engines?: NodeEngines,
  ) => void;
  /** The arrows after the dropdown: load the previous (-1) or next (+1) preset — drawn only when given. */
  onStep?: (module: string, step: -1 | 1) => void;
}) {
  // An arrow is a button of its own, kept off the pane like the dropdown, which loads a preset at once.
  const arrow = (step: -1 | 1) => (
    <button
      type="button"
      className="dgx-engine dgx-preset-step"
      title={step < 0 ? l.previousPreset : l.nextPreset}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onStep?.(module, step);
      }}
    >
      {step < 0 ? <ChevronLeft /> : <ChevronRight />}
    </button>
  );
  return (
    <>
      {/* Kept off the pane like a widget's press, or it arms a pan and the click never lands. */}
      {engines && (
        <button
          type="button"
          className="dgx-engine dgx-engine-pick"
          title={l.engineNamed(engines.current)}
          aria-label={l.engineNamed(engines.current)}
          aria-haspopup="dialog"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            onPresets(module, r.left, r.bottom + 2, engines);
          }}
        >
          <b>{engines.current}</b>
          <ChevronDown />
        </button>
      )}
      <button
        type="button"
        className={`dgx-engine dgx-preset${current ? " on" : ""}`}
        style={{ minWidth: PRESET_BUTTON_W }}
        title={current ? l.presetNamed(current) : l.presetsOfModule}
        // Named after the preset it holds, so a screen reader hears what is loaded; the title is its description.
        aria-label={current ? l.presetLoaded(current) : l.preset}
        aria-haspopup="menu"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          onPresets(module, r.left, r.bottom + 2);
        }}
      >
        <span>{current ?? l.preset}</span>
        <ChevronDown />
      </button>
      {onStep && arrow(-1)}
      {onStep && arrow(1)}
    </>
  );
}
