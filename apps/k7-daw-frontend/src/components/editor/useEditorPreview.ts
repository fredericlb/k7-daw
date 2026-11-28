// useEditorPreview.ts — what the open file lets you hear: the sound auditioned from a gutter ▶ and its
// docked strip, dropped when the file changes. It also points the minimap at the file's clip or
// track.

import {
  fileStem,
  inActiveProject,
  isClipFile,
  isSeqFile,
  isTrackFile,
  norm,
  resolveGutterSource,
  toProjectRelative,
} from "@studio/k7-wasm/paths";
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { api } from "../../api";
import { useDocPerRevision } from "../../hooks/useDocPerRevision";
import { m } from "../../paraglide/messages.js";
import { type PreviewStrip, previewStrips } from "../../previewStrip";
import type { useVerbs } from "../../state/shellStore";
import type { Diagnostic, FileContent, Hints, PreviewReq } from "../../types";
import type { SeqTab } from "../EditorToolbar";
import type { MinimapItem } from "../Minimap";

interface UseEditorPreviewDeps {
  activeProject: string | null;
  diagnostics: Diagnostic[];
  file: FileContent | null;
  hints: Hints;
  onOpenItem: (item: MinimapItem | null) => void;
  setStatus: ReturnType<typeof useVerbs>["setStatus"];
  setTab: Dispatch<SetStateAction<SeqTab>>;
}

export function useEditorPreview(d: UseEditorPreviewDeps) {
  const {
    activeProject,
    diagnostics,
    file,
    hints,
    onOpenItem,
    setStatus,
    setTab,
  } = d;
  // The last sound auditioned from a gutter ▶, docked under the editor until dismissed or the file changes.
  const [preview, setPreview] = useState<PreviewStrip | null>(null);
  const [strips] = useState(() => previewStrips(setPreview));

  // Point the minimap at the open file's entity: a clip or sequence highlights a clip, a track file a track.
  const minimapPath = file && !file.binary ? file.path : null;
  useEffect(() => {
    const p = norm(minimapPath ?? "");
    const stem = fileStem(p);
    const item: MinimapItem | null =
      // A file of ANOTHER project in this workspace points at nothing here: the minimap draws the
      // one the engine holds, and its ids are that project's — @studio/k7-wasm/paths.
      !minimapPath || !inActiveProject(p, activeProject)
        ? null
        : isClipFile(p) || isSeqFile(p)
          ? { kind: "clip", id: stem }
          : isTrackFile(p)
            ? { kind: "track", id: stem }
            : null;
    onOpenItem(item);
  }, [minimapPath, onOpenItem, activeProject]);

  // A new file — drop the previous preview, and whatever is still being read for it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the path IS the signal.
  useEffect(() => {
    strips.close();
  }, [file?.path, strips]);

  // One compile per change token: the effect below re-runs on every keystroke, and the doc does not move with one.
  const projectDoc = useDocPerRevision();

  // Audition from a gutter ▶: play it AND fetch a waveform to dock. Playback happens regardless of the fetch.
  const previewSound = useCallback(
    (req: PreviewReq) => strips.open(req, projectDoc, hints.projectRoot || ""),
    [hints.projectRoot, projectDoc, strips],
  );

  // A gutter ▶ handler with a STABLE identity: an inline arrow would reconfigure CodeMirror on every keystroke.
  const filePath = file?.path ?? "";

  /** A sequence opens on its NOTES, keyed on the PATH — a LAYOUT effect, so the swap lands before the paint. */
  useLayoutEffect(() => {
    setTab(filePath && isSeqFile(filePath) ? "roll" : "text");
  }, [filePath]);

  // The open file's findings, matched by the project-relative path the loader reports; memoized so typing is cheap.
  const fileDiagnostics = useMemo<Diagnostic[]>(() => {
    if (!filePath) return [];
    const rel = toProjectRelative(filePath, activeProject);
    return diagnostics.filter((d) => d.file === rel);
  }, [diagnostics, filePath, activeProject]);
  const handlePreview = useCallback(
    (req: PreviewReq) => {
      // A rack's source is a filename beside the module file — resolve it project-relative so both ends find it.
      const r: PreviewReq =
        req.kind === "clip"
          ? req
          : {
              ...req,
              source: resolveGutterSource(req.source, filePath, activeProject),
            };
      void api.preview(r).catch((e) => {
        setStatus(
          m["status.editor.previewFailed"]({ message: (e as Error).message }),
          "error",
        );
      });
      void previewSound(r);
    },
    [previewSound, setStatus, filePath, activeProject],
  );

  /** The waveform strip's ▶ — send the request the strip already carries and nothing else: no second resolve, no preview sound. */
  const playStrip = useCallback(
    async (req: PreviewReq) => {
      try {
        const { start, length } = await api.preview(req);
        return { start, length };
      } catch (e) {
        setStatus(
          m["status.editor.previewFailed"]({ message: (e as Error).message }),
          "error",
        );
        return null; // no sound, so no playhead: the strip draws nothing rather than a lie
      }
    },
    [setStatus],
  );

  return {
    preview,
    strips,
    minimapPath,
    projectDoc,
    filePath,
    fileDiagnostics,
    handlePreview,
    playStrip,
  };
}
