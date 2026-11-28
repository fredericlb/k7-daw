// widgetKinds.ts — what the grid editor draws for each widget KIND: its icon, in palette order (names: labels.ts).
// Whether a kind binds or carries a range, and which fields survive a change of type, are Rust's (`@studio/k7-wasm/panel`).

import {
  Activity,
  AudioWaveform,
  Circle,
  FileSearch,
  Group,
  Hash,
  List,
  type LucideIcon,
  Monitor,
  RectangleHorizontal,
  SlidersHorizontal,
  SlidersVertical,
  ToggleLeft,
  Type,
} from "@studio/ui/icons";
import type { WidgetType } from "./moduleUi";

export const TYPES: { type: WidgetType; icon: LucideIcon }[] = [
  { type: "knob", icon: Circle },
  { type: "slider", icon: SlidersHorizontal },
  { type: "fader", icon: SlidersVertical },
  { type: "toggle", icon: ToggleLeft },
  { type: "dropdown", icon: List },
  { type: "filepicker", icon: FileSearch },
  { type: "button", icon: RectangleHorizontal },
  { type: "number", icon: Hash },
  { type: "meter", icon: Activity },
  { type: "waveform", icon: AudioWaveform },
  { type: "lcdscreen", icon: Monitor },
  { type: "label", icon: Type },
  { type: "group", icon: Group },
];

export const ICON: Record<WidgetType, LucideIcon> = Object.fromEntries(
  TYPES.map((t) => [t.type, t.icon]),
) as Record<WidgetType, LucideIcon>;

export { bindable, GROUP_COLOR, ranged, retype } from "@studio/k7-wasm/panel";
