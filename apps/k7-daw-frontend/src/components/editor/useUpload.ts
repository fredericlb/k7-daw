// useUpload.ts — OS files dropped on the tree: each uploaded into the dropped folder, one at a time,
// skipping names that exist, with the progress the foot of the pane draws. A dropped folder lands
// as a folder.

import { LIBRARIES_DIR } from "@studio/k7-wasm/consts";
import { showToast } from "@studio/project-shell/toast";
import type { DroppedFile } from "@studio/ui/file-tree";
import { useCallback, useState } from "react";
import { api } from "../../api";
import { m } from "../../paraglide/messages.js";
import type { useVerbs } from "../../state/shellStore";

interface UseUploadDeps {
  onChanged: () => void;
  refresh: (want?: { tree: boolean; hints: boolean }) => Promise<void>;
  refreshLibraries: () => Promise<void>;
  setStatus: ReturnType<typeof useVerbs>["setStatus"];
}

export function useUpload(d: UseUploadDeps) {
  const { onChanged, refresh, refreshLibraries, setStatus } = d;
  // Drop OS files onto the tree: upload each into the dropped folder, sequentially, skipping existing names.
  const [uploadState, setUploadState] = useState<{
    fileName: string;
    loaded: number;
    total: number;
    done: number;
    count: number;
  } | null>(null);

  // `files` carry the path they sat at, so a dropped FOLDER lands as a folder (see the shared tree's lib/droppedEntries.ts).
  const uploadFiles = useCallback(
    async (dir: string, files: DroppedFile[]) => {
      if (!files.length) return;
      // The files as they are, streamed from disk by the upload: their sizes give the total without reading them.
      const entries = files.map(({ path, file }) => ({
        name: path,
        bytes: file as Blob,
        size: file.size,
      }));
      const totalBytes = entries.reduce((s, e) => s + e.size, 0);
      let loadedSoFar = 0;
      let added = 0;
      let skipped = 0;
      setUploadState({
        fileName: entries[0].name,
        loaded: 0,
        total: totalBytes,
        done: 0,
        count: entries.length,
      });
      for (let i = 0; i < entries.length; i++) {
        const { name, bytes, size } = entries[i];
        // Track this file's starting offset in the cumulative total.
        const fileOffset = loadedSoFar;
        try {
          await api.uploadWithProgress(dir, name, bytes, (loaded) => {
            setUploadState((prev) =>
              prev
                ? {
                    ...prev,
                    loaded: fileOffset + loaded,
                    fileName: name,
                    done: i,
                  }
                : prev,
            );
          });
          loadedSoFar += size;
          added++;
        } catch (e) {
          loadedSoFar += size; // count skipped files toward total so the bar completes
          const err = e as Error & { status?: number };
          if (err.status === 409) skipped++;
          else {
            setUploadState(null);
            setStatus(
              m["status.editor.uploadFailed"]({ name, message: err.message }),
              "error",
            );
            showToast({
              message: m["status.editor.uploadFailedShort"]({ name }),
              variant: "error",
            });
            return;
          }
        }
      }
      setUploadState(null);
      await refresh(); // the new files join the tree + completions
      // A sound dropped into a LIBRARY lists under the Libraries tab, which reads its own route.
      if (dir.startsWith(`${LIBRARIES_DIR}/`)) void refreshLibraries();
      onChanged(); // a dropped clip/asset may change the project
      const uploaded =
        dir === "."
          ? m["status.editor.uploadedRoot"]({ count: added })
          : m["status.editor.uploaded"]({ count: added, dir });
      const msg = skipped
        ? m["status.editor.uploadedSkipped"]({ uploaded, skipped })
        : uploaded;
      setStatus(msg);
    },
    [refresh, refreshLibraries, onChanged, setStatus],
  );

  return { uploadState, uploadFiles };
}
