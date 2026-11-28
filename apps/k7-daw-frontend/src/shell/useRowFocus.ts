// useRowFocus.ts — a double-click on a timeline header points the whole shell at that row: its file in
// the editor, its modules in the event panel, the graph framed on it. The nonce is what makes the
// same row re-frame.

import { entityFile } from "@studio/k7-wasm/paths";
import { type RefObject, useCallback, useRef, useState } from "react";
import type { EditorHandle } from "../components/EditorTab";
import { useLatest } from "../hooks/useLatest";
import type { SetStatus } from "../hooks/useLogs";
import { m } from "../paraglide/messages.js";
import type { RowTarget } from "../rows";
import type { GraphSlot } from "../ui/commands/context";

interface UseRowFocusDeps {
  editorRef: RefObject<EditorHandle | null>;
  openEvent: (slot: NonNullable<GraphSlot | null>) => void;
  openInEditor: (arg: string, reveal?: boolean) => string | null;
  setStatus: SetStatus;
}

export function useRowFocus(d: UseRowFocusDeps) {
  const { editorRef, openEvent, openInEditor, setStatus } = d;
  // --- following a track across the panes ------------------------------------------

  // A double-click on a timeline header says 'this one' to the whole shell; the nonce is what makes the SAME track re-frame.
  const [graphFocus, setGraphFocus] = useState<{
    id: string;
    nonce: number;
  } | null>(null);
  const focusNonce = useRef(0);
  // What the status line said about the file, so the canvas's answer is added to it rather than replacing it.
  const focusLine = useRef("");
  // Read through a ref: `openInEditor` follows fullscreen and focus, and the panels this is handed to are memoised.
  const openInEditorRef = useLatest(openInEditor);
  const focusRowInPanes = useCallback(
    (target: RowTarget) => {
      // Named, not fuzzy-matched: a lane lives in `nodes/`, or in a chain project's `tracks/` (apps/k7-daw-wasm/song/docs/chainFiles.md).
      const files = editorRef.current?.files() ?? [];
      const file =
        entityFile(files, "nodes", target.id) ??
        entityFile(files, "tracks", target.id);
      const path = file && openInEditorRef.current(file, false);
      focusLine.current = `${target.id} — ${path ?? m["status.noNodesFile"]()}`;
      setStatus(focusLine.current);
      focusNonce.current += 1;
      setGraphFocus({ id: target.id, nonce: focusNonce.current });
      // …and the lane's modules, side by side, in the event panel; the framing above still happens — a picture lane's too.
      if (target.kind === "track" || target.kind === "video")
        openEvent({ kind: "trackModules", trackId: target.id });
    },
    [openEvent],
  );
  // The canvas reports what the framing found: a track wired to nothing has to say so, or the double-click reads as a miss.
  const reportFramed = useCallback((chains: number) => {
    setStatus(
      chains
        ? chains > 1
          ? m["status.framedMany"]({ line: focusLine.current, count: chains })
          : m["status.framedOne"]({ line: focusLine.current })
        : m["status.framedNone"]({ line: focusLine.current }),
    );
  }, []);

  return { graphFocus, focusRowInPanes, reportFramed };
}
