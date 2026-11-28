// A small compiled song for the mount tests: a grouped lane with clips, a lone lane and a marker.

import type { WebProject, WebTrack } from "../types";

const track = (id: string, over: Partial<WebTrack> = {}): WebTrack => ({
  id,
  name: id,
  group: "",
  generated: false,
  contentType: "audio",
  color: "#6b7280",
  mute: false,
  solo: false,
  clips: [],
  plugins: [],
  ...over,
});

export const SONG: WebProject = {
  name: "Smoke",
  tempo: 120,
  timeSigNumerator: 4,
  timeSigDenominator: 4,
  masterVolume: 0,
  tracks: [
    track("kick", {
      group: "drums",
      clips: [
        {
          type: "audio",
          id: "k1",
          name: "kick-loop",
          start: 0,
          length: 8,
        } as unknown as WebTrack["clips"][number],
      ],
    }),
    track("bass", {
      contentType: "midi",
      clips: [
        {
          type: "midi",
          id: "b1",
          name: "bass-line",
          start: 4,
          length: 4,
          notes: [],
        } as unknown as WebTrack["clips"][number],
      ],
    }),
  ],
  groups: [{ id: "drums", name: "Drums", color: "", mute: false, solo: false }],
  metronome: false,
  metronomeLevel: 0.5,
  countIn: 0,
  markers: [
    { name: "Verse", beat: 4 } as unknown as WebProject["markers"][number],
  ],
};
