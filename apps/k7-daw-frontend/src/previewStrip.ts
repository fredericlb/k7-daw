// previewStrip.ts — the waveform strip a gutter ▶ docks, built from a compiled document that takes a
// moment to arrive: only the newest request's answer is shown (latestAnswer.ts).

import { latestAnswer } from "./latestAnswer";
import type { PreviewReq, WebClip, WebProject } from "./types";

export interface PreviewStrip {
  project: WebProject;
  clip: WebClip;
  sliceRanges?: {
    symbol: string;
    from: number;
    to: number;
    hollow?: boolean;
  }[];
  // The request that opened it, kept so the strip's ▶ can play it again — a source preview's id is a PATH, not a clip name.
  play: PreviewReq;
}

const audioClip = (id: string, name: string): WebClip => ({
  id,
  type: "audio",
  name,
  start: 0,
  length: 0,
  notes: [],
});

/** The strip for `req` against `project`, a source resolved under the workspace's `root`. */
export function stripFor(
  req: PreviewReq,
  project: WebProject,
  root: string,
): PreviewStrip {
  if (req.kind === "clip")
    return { project, play: req, clip: audioClip(req.clip, req.clip) };
  const top = root.replace(/[\\/]+$/, "");
  // ALREADY-absolute stays untouched: prefixing the root onto one built a path nothing could ever stat.
  const abs =
    !top || /^([A-Za-z]:[\\/]|[\\/])/.test(req.source)
      ? req.source
      : [top, ...req.source.split(/[\\/]/)].filter(Boolean).join("/");
  const name = req.source.split(/[\\/]/).pop() || req.source;
  return {
    project,
    clip: audioClip(abs, name),
    // The RESOLVED request — `handlePreview` rewrites a rack's relative source before playing it, and the raw one would miss.
    play: req,
    sliceRanges:
      req.kind === "slice"
        ? [{ symbol: "▶", from: req.from, to: req.to }]
        : undefined,
  };
}

export function previewStrips(show: (strip: PreviewStrip | null) => void) {
  const ask = latestAnswer(show);
  return {
    /** Dock the strip for `req` once the document is read, unless something newer was asked meanwhile. */
    open: async (
      req: PreviewReq,
      project: () => Promise<WebProject>,
      root: string,
    ): Promise<void> => {
      const answer = ask();
      try {
        answer(stripFor(req, await project(), root));
      } catch {
        /* the sound still played; only the waveform preview is unavailable */
      }
    },
    /** Take the strip down, and with it whatever is still being read. */
    close: (): void => ask()(null),
  };
}
