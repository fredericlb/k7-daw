// useDeskReads.ts — what the desk reads off disk and the file service: the bindings, the cue sheet,
// the playlist and the compiled document, again when the project moves. Each may fail alone, and a
// failed read KEEPS what the desk had on the same project; another project's would be wrong.

import type { ProjectDoc } from "@studio/engine-protocol/project";
import type { MixView as MixViewFile } from "@studio/k7-wasm/text";
import { projectApi as api } from "@studio/project-shell/project";
import { useEffect, useRef, useState } from "react";
import { readMixText, readMixView, readPlaylistText } from "./mixView";

/** A read that failed: the desk keeps what it had rather than reading the blip as "empty". */
const KEEP = Symbol("keep");

export function useDeskReads(
  project: string,
  rev: string,
  mapping: MixViewFile | undefined,
  playlist: string | undefined,
  /** The cue sheet's text and the project it was read for — stable, and null when it was not read. */
  cueSheetRead: (text: string, from: string | null) => void,
) {
  const [view, setView] = useState<MixViewFile>({});
  const [compiled, setCompiled] = useState<ProjectDoc | null>(null);
  // Which project the desk's reads belong to.
  const shownProject = useRef<string | null>(null);
  /** \`undefined\` until the read lands, and again for a surface naming no playlist — so the effect sets it. */
  const [playlistText, setPlaylistText] = useState<string | null | undefined>(
    undefined,
  );

  // The bindings and the compile, refetched when the project moves — each allowed to fail alone, in parallel.
  useEffect(() => {
    let stop = false;
    // A failed read KEEPS what the desk had (`KEEP`) — on the same project; another project's would be wrong.
    const sameProject = shownProject.current === project;
    const kept = <T>(p: Promise<T>): Promise<T | typeof KEEP> =>
      p.catch(() => KEEP);
    void (async () => {
      const [v, cues, list, doc] = await Promise.all([
        // The host's own map wins and skips the read: an k7 song has no `views/mix.k7x` to ask for.
        mapping ? Promise.resolve(mapping) : kept(readMixView(project)),
        kept(readMixText(project)),
        // Not read when the surface names none: a 404 per reload would say "missing" about an unclaimed file.
        playlist
          ? kept(readPlaylistText(playlist))
          : Promise.resolve(undefined),
        kept(api.engineDoc()),
      ]);
      if (stop) return;
      shownProject.current = project;
      if (v !== KEEP) setView(v);
      else if (!sameProject) setView({});
      if (cues !== KEEP) cueSheetRead(cues, project);
      else if (!sameProject) cueSheetRead("", null);
      if (list !== KEEP) setPlaylistText(list);
      else if (!sameProject) setPlaylistText(null);
      if (doc !== KEEP) setCompiled(doc);
      else if (!sameProject) setCompiled(null);
    })();
    return () => {
      stop = true;
    };
  }, [project, rev, mapping, playlist]);

  return { view, compiled, playlistText };
}
