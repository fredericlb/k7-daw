// RepoTree.tsx — a workspace's tree as the file service holds it, with an "Ouvrir dans k7" button on
// every folder that is a project, and the file a click picks drawn read-only beside it.
// Read-only: what is written in a project is written once it is open. See ../../docs/projects.md.

import { norm } from "@studio/k7-wasm/paths";
import { Button } from "@studio/ui/button";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  File,
  Folder,
  FolderOpen,
} from "@studio/ui/icons";
import { Spinner } from "@studio/ui/spinner";
import type { AccountWorkspace, FileNode } from "@studio/web-protocol";
import type { ProjectApp } from "@studio/web-protocol/projects";
import { sortNodes } from "@studio/web-protocol/tree";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorNote } from "../components/ErrorNote";
import { WorkspaceGitBar } from "../git/GitBar";
import { useGitTransport } from "../git/GitContext";
import { m } from "../paraglide/messages.js";
import type { AccountFiles } from "./api";
import { FileViewer } from "./FileViewer";
import { type TreeSource, workspaceSource } from "./workspaceFiles";

interface RowProps {
  node: FileNode;
  depth: number;
  open: Set<string>;
  onToggle: (path: string) => void;
  projectHref?: (path: string, app: ProjectApp) => string;
  selected: string | null;
  onSelect: (path: string) => void;
}

function Row(props: RowProps) {
  const { node, depth, open, onToggle, projectHref, selected, onSelect } =
    props;
  const isOpen = open.has(node.path);
  const pad = { paddingLeft: `${depth * 14 + 8}px` };
  const key = norm(node.path);
  if (!node.dir) {
    return (
      <button
        type="button"
        className={`flex w-full items-center gap-2 py-0.5 pr-2 text-left text-sm text-fg-2 hover:bg-row/50 ${
          key === selected ? "bg-row" : ""
        }`}
        style={pad}
        onClick={() => onSelect(key)}
        title={node.path}
      >
        <File className="h-3.5 w-3.5 shrink-0 opacity-60" />
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
      </button>
    );
  }
  return (
    <>
      <div className="flex items-center gap-2 py-0.5 pr-2 text-sm" style={pad}>
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-fg-1"
          onClick={() => onToggle(node.path)}
        >
          {isOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          )}
          {node.project ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-primary-text" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 opacity-60" />
          )}
          <span className={node.project ? "truncate font-medium" : "truncate"}>
            {node.name}
          </span>
        </button>
        {/* An ANCHOR, not a router link: the project is the router's basename, so leaving for it is a whole-page navigation. */}
        {node.app && projectHref && (
          <Button size="sm" variant="secondary" asChild>
            <a href={projectHref(node.path, node.app)}>
              <ArrowRight className="h-3.5 w-3.5" />{" "}
              {m["repos.openIn"]({ app: node.app })}
            </a>
          </Button>
        )}
      </div>
      {isOpen &&
        node.children?.map((c) => (
          <Row key={c.path} {...props} node={c} depth={depth + 1} />
        ))}
    </>
  );
}

export function RepoTree({
  workspace,
  files,
  nodes,
  error = null,
  onRetry,
  onBack,
  projectHref,
}: {
  workspace: AccountWorkspace;
  /** The file service the viewer reads through; null draws the tree with nothing to open. */
  files: AccountFiles | null;
  /** null until the file service has answered — that is not an empty workspace. */
  nodes: FileNode[] | null;
  /** The read failed: the service's text, folded under the headline drawn in place of the tree. */
  error?: string | null;
  onRetry: () => void;
  onBack: () => void;
  /** A project's address, not the act of opening it: the row makes it a real link. */
  projectHref: (path: string, app: ProjectApp) => string;
}) {
  const source = files ? workspaceSource(files, workspace.name) : null;
  const gitTransport = useGitTransport();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b px-6 py-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> {m["home.projects"]()}
        </Button>
        <span className="truncate font-medium">{workspace.name}</span>
      </div>
      {error ? (
        <div className="flex flex-col gap-3 p-6">
          <ErrorNote
            failure={{
              title: m["repos.treeFailed"]({ name: workspace.name }),
              detail: error,
            }}
          />
          <div className="flex gap-2">
            <Button onClick={onRetry}>{m["common.retry"]()}</Button>
            <Button variant="glass" onClick={onBack}>
              {m["common.back"]()}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <WorkspaceGitBar
            transport={gitTransport}
            workspace={workspace.name}
          />
          <FilesTree source={source} nodes={nodes} projectHref={projectHref} />
        </>
      )}
    </div>
  );
}

/** The tree, and the picked file read-only beside it. */
function FilesTree({
  source,
  nodes,
  projectHref,
}: {
  /** What the viewer reads through; null draws the tree with nothing to open. */
  source: TreeSource | null;
  /** null until the file service has answered — that is not an empty tree. */
  nodes: FileNode[] | null;
  projectHref?: (path: string, app: ProjectApp) => string;
}) {
  // Reading order, at every level: folders first, then by name.
  const rows = useMemo(() => (nodes ? sortNodes(nodes) : null), [nodes]);
  const [selected, setSelected] = useState<string | null>(null);
  // The folders open at the start: the first level is enough, and a workspace opening fully collapsed hides what anybody comes here for.
  const [open, setOpen] = useState<Set<string>>(new Set());
  // Once per source, when the tree arrives: after that the folds are the person's own, including the ones they closed again.
  const seeded = useRef<string | null>(null);
  const key = source?.key ?? "";
  useEffect(() => {
    if (!rows || seeded.current === key) return;
    seeded.current = key;
    setSelected(null);
    setOpen(new Set(rows.filter((n) => n.dir).map((n) => n.path)));
  }, [rows, key]);
  const toggle = (path: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="max-h-[40vh] min-h-0 shrink-0 overflow-auto border-b py-2 md:max-h-none md:w-80 md:border-r md:border-b-0">
        {rows === null ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-fg-2">
            <Spinner size="sm" inherit />
            {m["repos.reading"]()}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-fg-2">
            {m["repos.emptyWorkspace"]()}
          </div>
        ) : (
          rows.map((n) => (
            <Row
              key={n.path}
              node={n}
              depth={0}
              open={open}
              onToggle={toggle}
              projectHref={projectHref}
              selected={selected}
              onSelect={setSelected}
            />
          ))
        )}
      </div>
      <div className="min-h-0 min-w-0 flex-1">
        {selected && source ? (
          <FileViewer source={source} path={selected} />
        ) : (
          <div className="p-8 text-center text-sm text-fg-2">
            {m["repos.pickFile"]()}
          </div>
        )}
      </div>
    </div>
  );
}
