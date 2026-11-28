// useDockedSource.ts — what the open file has behind it: the source fed to the shell's Editor panel and
// the audio clip docked under the code pane, read again when the plan's key or the reload counter
// moves.

import { clipWindowBand } from "@studio/k7-wasm/buffer";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useEffect,
} from "react";
import type { DockPlan } from "../../dockPlan";
import { gridOf } from "../../dockPlan";
import type { EditFocus } from "../../shellEquality";
import type { PreviewReq, WebClip, WebProject } from "../../types";

interface UseDockedSourceDeps {
  active: boolean;
  contentRef: RefObject<string>;
  onEditTarget: (t: EditFocus | null) => void;
  planKey: string;
  planRef: RefObject<DockPlan>;
  projectDoc: () => Promise<WebProject>;
  reloadKey: number;
  setAudioClip: Dispatch<
    SetStateAction<{
      project: WebProject;
      clip: WebClip;
      whole?: boolean | undefined;
      sliceRanges?:
        | {
            symbol: string;
            from: number;
            to: number;
            color?: string | undefined;
            hollow?: boolean | undefined;
          }[]
        | undefined;
      play?: PreviewReq | undefined;
    } | null>
  >;
}

export function useDockedSource(d: UseDockedSourceDeps) {
  const {
    active,
    contentRef,
    onEditTarget,
    planKey,
    planRef,
    projectDoc,
    reloadKey,
    setAudioClip,
  } = d;
  // Feed the shared Editor panel the SOURCE behind the open file, so the bottom pane shows what you're looking at.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the plan's key and the reload counter are the signals; the plan itself is read through a ref.
  useEffect(() => {
    if (!active) return;
    const plan = planRef.current;
    let cancelled = false;
    const nothing = () => {
      setAudioClip(null);
      onEditTarget(null);
    };
    /** The compiled document, then what to dock off it; a document that cannot be read docks nothing. */
    const withDoc = (
      dock: (proj: WebProject) => void,
      failed: () => void = nothing,
    ) => {
      void projectDoc()
        .then((proj) => {
          if (!cancelled) dock(proj);
        })
        .catch(() => {
          if (!cancelled) failed();
        });
    };
    const audio = (id: string, name = id): WebClip => ({
      id,
      type: "audio",
      name,
      start: 0,
      length: 0,
      notes: [],
    });

    if (plan.kind === "rackSeq") {
      const { path, source, ranges } = plan;
      withDoc(
        (project) => {
          // The rack's shared SOURCE, whole: a slice rack's windows belong to its symbols, and the file itself declares none.
          setAudioClip({
            project,
            clip: audio(source),
            sliceRanges: ranges,
            play: { kind: "source", source },
          });
          onEditTarget(null);
        },
        () => {
          setAudioClip(null);
          onEditTarget({ kind: "seq", path });
        },
      );
    } else if (plan.kind === "seq") {
      // Notes are inline in the sequence file — name it, and a keystroke leaves the shell still.
      setAudioClip(null);
      onEditTarget({ kind: "seq", path: plan.path });
    } else if (plan.kind === "clip") {
      // The clip as the engine sees it. A placed clip keeps its real start/length; an unplaced one previews at bar 1.
      withDoc((project) => {
        const placed = project.tracks
          .flatMap((t) => t.clips)
          .find((c) => c.id === plan.stem);
        // A video clip (or no source) has no waveform to show.
        const clip = placed ?? (plan.audio ? audio(plan.stem) : null);
        if (!clip) return nothing();
        if (clip.type !== "audio") {
          // A MIDI clip placed on a track → its piano roll in the bottom panel.
          setAudioClip(null);
          onEditTarget({ kind: "clip", project, clip });
          return;
        }
        // Audio docks in THIS pane, not the shared panel, and `whole`: the file you have open IS the material.
        setAudioClip({
          project,
          clip,
          whole: true,
          // The CLIP, not its source: the file's own `from`/`to` are what ▶ must honour, and the service resolves them from this id.
          play: { kind: "clip", clip: clip.id },
          // Editable: this buffer IS the clip file, so the band's edges are handles even when it trims nothing.
          sliceRanges: clipWindowBand(
            contentRef.current,
            gridOf(project),
            true,
          ),
        });
        onEditTarget(null);
      });
    } else if (plan.kind === "rack") {
      const { source, ranges } = plan;
      withDoc((project) => {
        setAudioClip({ project, clip: audio(source), sliceRanges: ranges });
        onEditTarget(null);
      });
    } else nothing();
    return () => {
      cancelled = true;
    };
  }, [active, planKey, reloadKey, onEditTarget, projectDoc]);
}
