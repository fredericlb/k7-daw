// useTreeOps.ts — the tree's actions, on the project's files and the libraries': rename, move, delete,
// new file, folder, module and node. The editor holds a PATH, so a move of the open file or of a
// folder above it opens it at its new place.

import { askConfirm } from "@studio/project-shell/ask";
import { showToast } from "@studio/project-shell/toast";
import { type Dispatch, type SetStateAction, useCallback } from "react";
import { api } from "../../api";
import { libraryOfPath } from "../../libraryTree";
import { m } from "../../paraglide/messages.js";
import type { EditFocus } from "../../shellEquality";
import type { useVerbs } from "../../state/shellStore";
import type { FileContent } from "../../types";

interface UseTreeOpsDeps {
  file: FileContent | null;
  onChanged: () => void;
  onEditTarget: (t: EditFocus | null) => void;
  open: (path: string) => Promise<boolean>;
  refresh: (want?: { tree: boolean; hints: boolean }) => Promise<void>;
  refreshLibraries: () => Promise<void>;
  setFile: Dispatch<SetStateAction<FileContent | null>>;
  setStatus: ReturnType<typeof useVerbs>["setStatus"];
}

export function useTreeOps(d: UseTreeOpsDeps) {
  const {
    file,
    onChanged,
    onEditTarget,
    open,
    refresh,
    refreshLibraries,
    setFile,
    setStatus,
  } = d;
  // One tree action: run it, refresh the tree, let `after` re-point the editor, repaint, and say what happened.
  const fileOp = useCallback(
    async <T>(
      run: () => Promise<T>,
      after: (result: T) => string,
      failed: (p: { message: string }) => string,
    ) => {
      try {
        const result = await run();
        await refresh();
        const said = after(result);
        onChanged();
        setStatus(said);
      } catch (e) {
        setStatus(failed({ message: (e as Error).message }), "error");
      }
    },
    [refresh, onChanged, setStatus],
  );

  // The editor holds a PATH: when the open file, or a folder above it, moved, open it at its new place.
  const followMove = useCallback(
    (path: string, newPath: string) => {
      const cur = file?.path;
      if (cur === path) void open(newPath);
      else if (cur?.startsWith(`${path}/`))
        void open(newPath + cur.slice(path.length));
    },
    [file?.path, open],
  );

  const renameEntry = useCallback(
    (path: string, newName: string) =>
      fileOp(
        () => api.renameFile(path, newName),
        ({ path: newPath }) => {
          followMove(path, newPath);
          return m["status.editor.renamed"]({ path: newPath });
        },
        m["status.editor.renameFailed"],
      ),
    [fileOp, followMove],
  );

  // Drag a row onto a folder — the same follow-the-open-file dance as a rename.
  const moveEntry = useCallback(
    (path: string, toDir: string) =>
      fileOp(
        () => api.moveFile(path, toDir),
        ({ path: newPath }) => {
          followMove(path, newPath);
          return m["status.editor.moved"]({ path: newPath });
        },
        m["status.editor.moveFailed"],
      ),
    [fileOp, followMove],
  );

  // Delete: recycle the entry (reversible), refresh, and close the open file if it lived under it.
  const deleteEntry = useCallback(
    async (path: string, isDir: boolean) => {
      const agreed = await askConfirm({
        title: m["ed.deleteTitle"]({
          kind: isDir ? m["ed.folderWord"]() : m["ed.fileWord"](),
          path,
        }),
        body: m["ed.trashBody"](),
        confirmLabel: m["project.delete"](),
        danger: true,
      });
      if (!agreed) return;
      await fileOp(
        () => api.deleteFile(path),
        () => {
          const cur = file?.path;
          if (cur === path || cur?.startsWith(`${path}/`)) {
            setFile(null);
            onEditTarget(null);
          }
          return m["status.editor.deleted"]({ path });
        },
        m["status.editor.deleteFailed"],
      );
    },
    [fileOp, file?.path, onEditTarget],
  );

  // A library change is live as soon as it is written: this only redraws the tab.
  const afterLibraryChange = useCallback(async () => {
    await refreshLibraries();
  }, [refreshLibraries]);

  const renameLibraryEntry = useCallback(
    async (path: string, newName: string) => {
      try {
        const { path: newPath, repointed } = await api.renameFile(
          path,
          newName,
        );
        await afterLibraryChange();
        // A module's ref is its path: the songs naming it were repointed too (apps/k7-daw-wasm/song/docs/moduleMove.md).
        if (repointed?.length) {
          await refresh();
          onChanged();
          setStatus(
            m["status.editor.renamedRepointed"]({
              path: newPath,
              count: repointed.length,
            }),
          );
        }
      } catch (e) {
        setStatus(
          m["status.editor.renameFailed"]({ message: (e as Error).message }),
          "error",
        );
      }
    },
    [afterLibraryChange, refresh, onChanged, setStatus],
  );

  const deleteLibraryEntry = useCallback(
    async (path: string, isDir: boolean) => {
      const library = libraryOfPath(path) ?? "";
      const agreed = await askConfirm({
        title: m["ed.deleteTitle"]({
          kind: isDir ? m["ed.folderWord"]() : m["ed.fileWord"](),
          path,
        }),
        body: m["ed.libraryDeleteBody"]({ library }),
        confirmLabel: m["project.delete"](),
        danger: true,
      });
      if (!agreed) return;
      try {
        await api.deleteFile(path);
        await afterLibraryChange();
      } catch (e) {
        setStatus(
          m["status.editor.deleteFailed"]({ message: (e as Error).message }),
          "error",
        );
      }
    },
    [afterLibraryChange, setStatus],
  );

  // A module dragged to another folder of its library: moved, and its refs repointed here.
  const moveLibraryModule = useCallback(
    async (path: string, toDir: string) => {
      try {
        const { from, to, repointed } = await api.moveLibraryModule(
          path,
          toDir,
        );
        await afterLibraryChange();
        await refresh();
        onChanged();
        setStatus(
          repointed.length
            ? m["status.editor.movedRepointed"]({
                from,
                to,
                count: repointed.length,
              })
            : m["status.editor.movedUnnamed"]({ from, to }),
        );
      } catch (e) {
        showToast({
          message: m["status.editor.moveFailed"]({
            message: (e as Error).message,
          }),
          variant: "error",
        });
      }
    },
    [afterLibraryChange, refresh, onChanged, setStatus],
  );

  // Right-click New file: create an empty project file inside the target folder.
  const createProjectFile = useCallback(
    (dir: string, name: string) => {
      const rel = `${dir}/${name}`;
      // EMPTY — a k7x file needs nothing, and pre-filling one would only be something to delete.
      return fileOp(
        () => api.write(rel, ""),
        () => {
          void open(rel);
          return m["status.editor.created"]({ path: rel });
        },
        m["status.editor.createFailed"],
      );
    },
    [fileOp, open],
  );

  // Right-click New folder: an empty folder inside the target, with nothing to open afterwards.
  const createFolder = useCallback(
    (dir: string, name: string) =>
      fileOp(
        () => api.createFolder(dir, name),
        ({ path }) => m["status.editor.folderCreated"]({ path }),
        m["status.editor.folderFailed"],
      ),
    [fileOp],
  );

  // Right-click Clone module: copy a module folder in the same category.
  const cloneModuleEntry = useCallback(
    (path: string, newName: string) =>
      fileOp(
        () => api.cloneModule(path, newName),
        ({ path: newPath }) => {
          void open(newPath);
          return m["status.editor.cloned"]({ path: newPath });
        },
        m["status.editor.cloneFailed"],
      ),
    [fileOp, open],
  );

  // New node: add an <node>.k7x and open it — the point of a node is to state what it overrides.
  const createNodeEntry = useCallback(
    (path: string) =>
      fileOp(
        () => api.createNode(path),
        ({ path: newPath }) => {
          void open(newPath);
          return m["status.editor.created"]({ path: newPath });
        },
        m["status.editor.nodeFailed"],
      ),
    [fileOp, open],
  );

  return {
    renameEntry,
    moveEntry,
    deleteEntry,
    renameLibraryEntry,
    deleteLibraryEntry,
    moveLibraryModule,
    createProjectFile,
    createFolder,
    cloneModuleEntry,
    createNodeEntry,
  };
}
