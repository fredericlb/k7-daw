import type { DeckId } from "./deckVocabulary";
import { hasPlugin, shownValue } from "./mixBindings";

type Binding = Parameters<typeof shownValue>[0];

export interface KnobRig {
  bindingFor: (control: string) => Binding;
  /** The optimistic layer: what the hand set and the engine has not answered. */
  eq: Record<string, number>;
  live: Parameters<typeof shownValue>[2];
  plugins: Set<string>;
  /** Paint a control and send it. */
  turn: (control: string, value: number) => void;
}

/** One knob of one deck. */
export function knob(rig: KnobRig, deck: DeckId, name: string) {
  const id = `${deck}.${name}`;
  return {
    value: (): number | undefined =>
      shownValue(rig.bindingFor(id), rig.eq[id], rig.live),
    live: (): boolean => {
      const b = rig.bindingFor(id);
      return !!b && hasPlugin(b, rig.plugins);
    },
    turn: (value: number) => rig.turn(id, value),
  };
}
