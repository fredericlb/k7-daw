// useTrackControls.ts — the per-track mixer state the timeline and the graph node
// controls both read (doc mute/solo/volume/pan + optimistic overrides + the engine's
// live armed set), and the toggle handler the m/s/r keys share with the buttons.
// Apart from App.tsx so the keys and the buttons share one implementation.

import type { TrackControlValues } from "@studio/ui-chains/graph";
import type { ChangedFile } from "@studio/web-protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DocTrack } from "./useProjectDoc";

export function useTrackControls(opts: {
  docTracks: DocTrack[];
  armed: string[];
  midiArmed: string | null;
  setMidiArmed: React.Dispatch<React.SetStateAction<string | null>>;
  midiSeqRef: React.RefObject<Record<string, { seqId: string; start: number }>>;
  /** The lanes a midi-in node feeds: they arm in the browser before they hold any sequence. */
  midiLanesRef?: React.RefObject<Set<string>>;
  /** May answer with the files it wrote, which scopes the reload a mute or solo needs. */
  quietCommand: (line: string) => Promise<unknown>;
  bumpReload: () => void;
  /** The reload scoped to those files; without it, or without a list, the reload is the unscoped one. */
  reloadWith?: (changed: ChangedFile[]) => void;
  /** Mute and solo are the VIEWER's, not the document's — a share has nothing to write to, so they reach only the visitor's session. */
  local?: boolean;
  /** The engine's live parameter write, which a fader in hand uses; without it a fader is heard on release only. */
  setPluginParam?: (id: string, name: string, value: number) => void;
  /** The engine's live mute and solo, heard before the verb's document lands. */
  mixLive?: (track: string, mix: { mute?: boolean; solo?: boolean }) => void;
}): {
  trackControls: Record<string, TrackControlValues>;
  onTrackToggle: (
    id: string,
    control: "mute" | "solo" | "arm" | "highlight",
  ) => void;
  onTrackSet: (
    id: string,
    control: "volume" | "pan",
    value: number,
    live?: boolean,
  ) => void;
  onTrackArm: (id: string) => void;
} {
  const {
    docTracks,
    armed,
    midiArmed,
    setMidiArmed,
    midiSeqRef,
    midiLanesRef,
    quietCommand,
    bumpReload,
    reloadWith,
    local = false,
    setPluginParam,
    mixLive,
  } = opts;

  // Optimistic mute/solo by track id: the tap flips at once, and the override drops once the refetched doc agrees.
  const [optMS, setOptMS] = useState<
    Record<string, { mute?: 0 | 1; solo?: 0 | 1; highlight?: 0 | 1 }>
  >({});

  // Optimistic volume/pan by track id: a fader in hand shows its own value until the refetched doc carries it.
  const [optVP, setOptVP] = useState<
    Record<string, { volume?: number; pan?: number }>
  >({});

  const trackControls = useMemo<Record<string, TrackControlValues>>(() => {
    const out: Record<string, TrackControlValues> = {};
    for (const t of docTracks) {
      const o = optMS[t.id];
      const vp = optVP[t.id];
      out[t.id] = {
        volume: vp?.volume ?? t.volume,
        pan: vp?.pan ?? t.pan,
        mute: o?.mute ?? (t.mute ? 1 : 0),
        solo: o?.solo ?? (t.solo ? 1 : 0),
        highlight: o?.highlight ?? (t.highlight ? 1 : 0),
        // Armed == the engine's audio arm OR being the MIDI capture target, so both kinds of recording read the same.
        arm: armed.includes(t.id) || midiArmed === t.id ? 1 : 0,
      };
    }
    return out;
  }, [docTracks, armed, optMS, optVP, midiArmed]);

  // The overrides as of this render, read by the toggle without re-creating it.
  const optMSRef = useRef(optMS);
  optMSRef.current = optMS;

  // The doc's own mute/solo, read to know what to flip TO without re-creating the callback on every refetch.
  const docMSRef = useRef<
    Record<string, { mute: 0 | 1; solo: 0 | 1; highlight: 0 | 1 }>
  >({});
  useEffect(() => {
    const m: Record<string, { mute: 0 | 1; solo: 0 | 1; highlight: 0 | 1 }> =
      {};
    for (const t of docTracks)
      m[t.id] = {
        mute: t.mute ? 1 : 0,
        solo: t.solo ? 1 : 0,
        highlight: t.highlight ? 1 : 0,
      };
    docMSRef.current = m;
    // A fresh doc IS the source of truth — except locally, where it never catches up, so clearing would silently un-mute every lane.
    if (!local) {
      setOptMS({});
      setOptVP({});
    }
  }, [docTracks, local]);

  // Toggle mute/solo/arm: flip optimistically, run, and only THEN bump the reload — refetching first reads stale state.
  const onTrackToggle = useCallback(
    (id: string, control: "mute" | "solo" | "arm" | "highlight") => {
      if (control === "arm") {
        // An instrument track arms for MIDI capture in the browser; an audio track arms in the ENGINE, hence `transport arm`.
        if (midiSeqRef.current[id] || midiLanesRef?.current.has(id)) {
          setMidiArmed((cur) => (cur === id ? null : id));
          return;
        }
        void quietCommand(`transport arm ${id}`);
        return;
      }
      const cur =
        optMSRef.current[id]?.[control] ?? docMSRef.current[id]?.[control] ?? 0;
      setOptMS((prev) => ({
        ...prev,
        [id]: { ...prev[id], [control]: cur ? 0 : 1 },
      }));
      // Locally the 'optimistic' override IS the value: no command to run, and nothing to reconcile against.
      if (local) return;
      // Heard now: the verb below writes it, and its document lands a second later on a phone; a solo un-mutes the lane it solos, as the verb does.
      if (control === "mute") mixLive?.(id, { mute: !cur });
      else if (control === "solo")
        mixLive?.(id, cur ? { solo: false } : { solo: true, mute: false });
      void quietCommand(`track ${control} ${id}`)
        .then((changed) =>
          Array.isArray(changed) && reloadWith
            ? reloadWith(changed as ChangedFile[])
            : bumpReload(),
        )
        .catch(bumpReload); // reconcile even if it failed
    },
    [
      quietCommand,
      bumpReload,
      reloadWith,
      midiSeqRef,
      midiLanesRef,
      setMidiArmed,
      local,
      mixLive,
    ],
  );

  // Arm, never disarm: a toggle sent on a stale `armed` (an arm whose echo is still on its way) would undo it.
  const onTrackArm = useCallback(
    (id: string) => {
      if (midiSeqRef.current[id] || midiLanesRef?.current.has(id)) {
        setMidiArmed(id);
        return;
      }
      void quietCommand(`transport arm ${id} on`);
    },
    [quietCommand, midiSeqRef, midiLanesRef, setMidiArmed],
  );

  // Commit a volume/pan knob by addressing the MIXER NODE, in the units the widget declares — `volume` in dB, needing no conversion at all.
  const mixerOf = useCallback(
    (id: string) => docTracks.find((t) => t.id === id),
    [docTracks],
  );
  // `live` is a fader in hand: the engine's plugin is set at once and nothing is written; the release commits.
  const onTrackSet = useCallback(
    (id: string, control: "volume" | "pan", value: number, live?: boolean) => {
      const track = mixerOf(id);
      if (!track?.mixer) return;
      setOptVP((prev) => ({
        ...prev,
        [id]: { ...prev[id], [control]: value },
      }));
      const param = control === "pan" ? "Pan" : "Volume";
      // The mixer's own units: Pan from −1 to +1, Volume in dB from −60 (MixerPlugin.cpp).
      const v = control === "pan" ? value * 2 - 1 : Math.max(-60, value);
      if (live) {
        if (track.mixerPlugin) setPluginParam?.(track.mixerPlugin, param, v);
        return;
      }
      const text = control === "pan" ? v.toFixed(2) : v.toFixed(1);
      // Quoted: a node ref carries a `:` and may carry spaces, and `node param` splits on them.
      void quietCommand(`node param "${track.mixer}" ${param} ${text}`);
    },
    [quietCommand, mixerOf, setPluginParam],
  );

  // No reload bump, deliberately: a knob is released dozens of times while mixing, and the next edit reconciles it.
  return { trackControls, onTrackToggle, onTrackSet, onTrackArm };
}
