// A collapsible file/folder tree with a right-click menu (or a ⋮ button and a
// long-press, opt-in), inline prompts, drag-to-move and OS file drops.
// Extracted from lanes's sidebar so calepin's note tree is the same widget.
// Everything app-specific is a prop: the menu is a list of TreeAction, the
// trailing widget a render prop. See apps/k7-daw-frontend/packages/ui/docs/file-tree.md.

import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { TreeMenu } from "./file-tree-menu";
import {
  ChevronRight,
  EllipsisVertical,
  File as FileIcon,
  Folder,
  FolderOpen,
} from "./icons";
import {
  type DroppedFile,
  dropEntries,
  readDroppedFiles,
} from "./lib/droppedEntries";
import { cn } from "./lib/utils";

export type { DroppedFile };

/** The minimum a node must carry. Apps extend it and keep their own fields. */
export interface TreeNode {
  name: string;
  path: string;
  dir?: boolean;
  children?: TreeNode[];
}

/** What a menu action acts on. `root` is the background click, which has no node. */
export interface TreeTarget<N extends TreeNode> {
  node: N | null;
  path: string;
  name: string;
  dir: boolean;
  root: boolean;
}

/** An action that asks for a string before it runs (rename, new file, …). */
export interface TreePrompt<N extends TreeNode> {
  placeholder?: string;
  /** Prefill — a rename starts from the current name. */
  initial?: (target: TreeTarget<N>) => string;
  /** The confirm button's label. */
  submit: string;
  /** A line above the field, e.g. showing what the value will produce — read once, with the prefill. */
  hint?: (target: TreeTarget<N>, value: string) => string;
}

/** A yes/no gate before it runs, no typing — mutually exclusive with `prompt`. */
export interface TreeConfirm<N extends TreeNode> {
  /** What is asked, e.g. "Delete Nirvana and everything under it?" */
  message: (target: TreeTarget<N>) => string;
  /** The affirmative button's label. */
  submit: string;
}

/** One entry of the right-click menu. */
export interface TreeAction<N extends TreeNode> {
  key: string;
  label: string | ((target: TreeTarget<N>) => string);
  /** Offered only when this returns true. Absent means always. */
  when?: (target: TreeTarget<N>) => boolean;
  /** Styled as destructive (Delete). */
  danger?: boolean;
  prompt?: TreePrompt<N>;
  confirm?: TreeConfirm<N>;
  /** `value` is the prompt's answer, "" for `confirm` or a plain action. */
  run: (target: TreeTarget<N>, value: string) => void;
}

/** The app's own question dialog, which the menu's prompts and confirms go through — the kit has none. */
export interface TreeAsk {
  confirm: (q: {
    title: string;
    body?: string;
    confirmLabel: string;
    danger?: boolean;
  }) => Promise<boolean>;
  text: (q: {
    title: string;
    body?: string;
    initial?: string;
    placeholder?: string;
    confirmLabel: string;
  }) => Promise<string | null>;
}

/** MIME of an internal row drag — what onMove listens for. */
export const TREE_DRAG_MIME = "application/x-frediverse-tree-path";

// Every ancestor prefix of a path, so the tree can open down to it.
function ancestorsOf(path: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!path || path === ".") return out;
  // The empty path — a synthetic ROOT row, which some callers wrap their nodes in to get a
  // visible top level. Every path sits under it, but prefix-building can never produce it, so
  // seeding expansion from this set alone re-seeded that row CLOSED and revealed nothing.
  out.add("");
  const parts = path.split("/");
  for (let i = 1; i <= parts.length; i++) out.add(parts.slice(0, i).join("/"));
  return out;
}

// Default file-drag test: the canonical "Files" entry, or an item of kind "file".
const defaultAcceptsFiles = (e: React.DragEvent): boolean => {
  const dt = e.dataTransfer;
  if (!dt) return false;
  if (Array.from(dt.types ?? []).includes("Files")) return true;
  return Array.from(dt.items ?? []).some((i) => i.kind === "file");
};

/**
 * Hand a drop to whichever handler the host gave, folders included.
 *
 * The entries are claimed SYNCHRONOUSLY (dropEntries) before anything is awaited: the
 * DataTransfer is emptied the instant this handler yields, and a walk that starts after an
 * `await` finds nothing. That is the bug this whole path exists to avoid.
 */
function dropInto(
  dir: string,
  e: React.DragEvent,
  onDropTree?: (dir: string, files: DroppedFile[]) => void,
  onDropFiles?: (dir: string, files: File[]) => void,
): void {
  if (onDropTree) {
    const entries = dropEntries(e.dataTransfer);
    const flat = Array.from(e.dataTransfer.files); // the fallback, also read before yielding
    void readDroppedFiles(entries).then((files) => {
      if (files.length) onDropTree(dir, files);
      // A browser with no entry API at all still drops plain files, which have no folders in them.
      else if (flat.length)
        onDropTree(
          dir,
          flat.map((file) => ({ path: file.name, file })),
        );
    });
    return;
  }
  const files = Array.from(e.dataTransfer.files);
  if (files.length) onDropFiles?.(dir, files);
}

// A row drag carries the source path under our own MIME, so a move never looks like an upload.
const draggedPath = (e: React.DragEvent): string | null =>
  Array.from(e.dataTransfer?.types ?? []).includes(TREE_DRAG_MIME)
    ? e.dataTransfer.getData(TREE_DRAG_MIME) || ""
    : null;

// Moving a folder into itself (or into its own subtree) would orphan it.
const isInside = (parent: string, child: string): boolean =>
  child === parent || child.startsWith(`${parent}/`);

interface RowProps<N extends TreeNode> {
  node: N;
  depth: number;
  // Where a top-level row's drop lands. A leaf targets its PARENT folder, and a top-level leaf's parent is not
  // expressible as a prefix of its own path — it is the tree's root, which only the tree knows.
  rootPath: string;
  activePath?: string | null;
  open: Record<string, boolean>;
  dropTarget: string | null;
  onToggle: (path: string) => void;
  onOpen?: (node: N) => void;
  opensOnName?: (node: N) => boolean;
  onDropTarget: (path: string | null) => void;
  onDropFiles?: (dir: string, files: File[]) => void;
  onDropTree?: (dir: string, files: DroppedFile[]) => void;
  onMove?: (from: string, toDir: string) => void;
  canMove?: (node: N) => boolean;
  onContext: (node: N, e: React.MouseEvent) => void;
  // Set by `rowMenuLabel`: the ⋮ button's name, and whether this row has anything to offer.
  menuLabel?: string;
  hasMenu: (node: N) => boolean;
  onMenuAt: (node: N, x: number, y: number) => void;
  acceptsFiles: (e: React.DragEvent) => boolean;
  icon?: (node: N, open: boolean) => ReactNode;
  isDisabled?: (node: N) => boolean;
  rowEnd?: (node: N) => ReactNode;
  nameEnd?: (node: N) => ReactNode;
}

function Row<N extends TreeNode>(props: RowProps<N>) {
  const {
    node,
    depth,
    rootPath,
    activePath,
    open,
    dropTarget,
    onToggle,
    onOpen,
    opensOnName,
    onDropTarget,
    onDropFiles,
    onDropTree,
    onMove,
    canMove,
    onContext,
    menuLabel,
    hasMenu,
    onMenuAt,
    acceptsFiles,
    icon,
    isDisabled,
    rowEnd,
    nameEnd,
  } = props;
  const pad = { paddingLeft: 8 + depth * 12 };
  const disabled = isDisabled?.(node) ?? false;
  const withMenu = !!menuLabel && hasMenu(node);
  // Shown on hover or focus where a pointer hovers, always where none does.
  const more = withMenu ? (
    <button
      type="button"
      aria-label={menuLabel}
      aria-haspopup="menu"
      onClick={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        onMenuAt(node, r.left, r.bottom);
      }}
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-fg-2 opacity-0 hover:text-fg-1 focus-visible:opacity-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:none)]:opacity-100 pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <EllipsisVertical className="h-4 w-4" />
    </button>
  ) : null;
  // No iOS callout or text selection under a held finger, which would bury the menu.
  const pressable = withMenu
    ? "group/row select-none [-webkit-touch-callout:none]"
    : undefined;

  // Both drops land on a folder, so one handler decides between them by what the drag carries.
  const dropHandlers = (dir: string) => ({
    // dragenter AND dragover: Firefox establishes the target on enter, so dragover alone refuses the first frames.
    onDragEnter: (e: React.DragEvent) => {
      if (!acceptsFiles(e) && draggedPath(e) === null) return;
      e.preventDefault();
      e.stopPropagation();
    },
    onDragOver: (e: React.DragEvent) => {
      const moving = draggedPath(e);
      if (moving !== null && (!onMove || isInside(moving, dir))) return;
      if (moving === null && !(acceptsFiles(e) && (onDropTree ?? onDropFiles)))
        return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = moving === null ? "copy" : "move";
      onDropTarget(dir);
    },
    onDrop: (e: React.DragEvent) => {
      const moving = draggedPath(e);
      if (moving !== null) {
        if (!onMove || isInside(moving, dir)) return;
        e.preventDefault();
        e.stopPropagation();
        onDropTarget(null);
        onMove(moving, dir);
        return;
      }
      if (!acceptsFiles(e) || !(onDropTree ?? onDropFiles)) return;
      e.preventDefault();
      e.stopPropagation();
      onDropTarget(null);
      dropInto(dir, e, onDropTree, onDropFiles);
    },
  });

  const draggable = !!onMove && (canMove?.(node) ?? true);
  const dragProps = draggable
    ? {
        draggable: true,
        onDragStart: (e: React.DragEvent) => {
          e.stopPropagation();
          e.dataTransfer.setData(TREE_DRAG_MIME, node.path);
          e.dataTransfer.effectAllowed = "move";
        },
      }
    : {};

  if (node.dir) {
    const isOpen = !!open[node.path];
    // A folder that is ALSO a thing you open — the médiathèque's modules, which hold their assets
    // and are edited as one row. Then the chevron folds and the NAME opens, which is two targets
    // rather than one; everywhere else the whole row folds, exactly as before.
    const opens = !!onOpen && !!opensOnName?.(node);
    // An opens row with NOTHING under it has nothing to fold — one target, not two.
    const hasNothingToFold = opens && !node.children?.length;
    // The whole subtree is this folder's drop zone: a nested file bubbles up, a nested folder claims itself.
    return (
      <div {...dropHandlers(node.path)}>
        <div
          className={cn(
            "flex items-center pr-1",
            // An openable folder is a row you select, so it highlights like a leaf does — on the
            // wrapper, for the same reason: a trailing badge would else cut the highlight short.
            opens && activePath === node.path && "bg-row",
            dropTarget === node.path &&
              "rounded bg-primary/20 ring-1 ring-inset ring-primary/60",
            pressable,
          )}
          style={pad}
          onContextMenu={(e) => {
            e.stopPropagation();
            onContext(node, e);
          }}
        >
          {hasNothingToFold ? (
            // Same width a chevron button occupies — without it the opens button below starts flush left.
            <span className="w-3.5 shrink-0" />
          ) : (
            <button
              type="button"
              {...(opens ? {} : dragProps)}
              onClick={() => onToggle(node.path)}
              aria-label={
                opens
                  ? `${isOpen ? "Collapse" : "Expand"} ${node.name}`
                  : undefined
              }
              className={cn(
                "flex min-w-0 items-center gap-1 py-0.5 text-left text-sm text-fg-2 hover:text-fg-1 pointer-coarse:min-h-11",
                // A chevron of its own is a 44 px square under a finger; a folding row is as tall.
                opens
                  ? "shrink-0 pointer-coarse:min-w-11 pointer-coarse:justify-center"
                  : "flex-1",
              )}
            >
              <ChevronRight
                className={cn(
                  "h-3.5 w-3.5 shrink-0 transition-transform",
                  isOpen && "rotate-90",
                )}
              />
              {!opens &&
                (icon?.(node, isOpen) ??
                  (isOpen ? (
                    <FolderOpen className="h-4 w-4 shrink-0" />
                  ) : (
                    <Folder className="h-4 w-4 shrink-0" />
                  )))}
              {!opens && <span className="truncate">{node.name}</span>}
              {!opens && nameEnd?.(node)}
            </button>
          )}
          {opens && (
            <button
              type="button"
              {...dragProps}
              onClick={() => onOpen?.(node)}
              className="flex min-w-0 flex-1 items-center gap-1 py-0.5 text-left text-sm text-fg-2 hover:text-fg-1 pointer-coarse:min-h-11"
            >
              {icon?.(node, isOpen) ?? <Folder className="h-4 w-4 shrink-0" />}
              <span className="truncate">{node.name}</span>
              {nameEnd?.(node)}
            </button>
          )}
          {rowEnd?.(node)}
          {more}
        </div>
        {isOpen &&
          node.children?.map((child) => (
            <Row
              {...props}
              key={child.path}
              node={child as N}
              depth={depth + 1}
            />
          ))}
      </div>
    );
  }

  // A leaf can still be dragged, and drops onto it land in its parent folder — which for a TOP-LEVEL leaf is the
  // root, not "". Deriving it from the path alone sent those drops to an empty directory: uploads landed nowhere
  // the user was looking, and it only started happening once onMove gave leaves drop handlers at all. Before that
  // they had none and the drop bubbled up to the pane, which had the root right.
  const parent = node.path.includes("/")
    ? node.path.slice(0, node.path.lastIndexOf("/"))
    : rootPath;
  return (
    <div
      {...(onMove ? dropHandlers(parent) : {})}
      className={cn(
        "flex items-center",
        // On the wrapper, not the button: a row with a trailing badge would
        // otherwise be highlighted only up to where the badge starts.
        activePath === node.path && "bg-row",
        pressable,
      )}
    >
      <button
        type="button"
        {...dragProps}
        style={pad}
        // Not `disabled` — that swallows right-clicks, and an unopenable entry still wants Rename/Delete.
        onClick={() => !disabled && onOpen?.(node)}
        onContextMenu={(e) => {
          e.stopPropagation();
          onContext(node, e);
        }}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1 py-0.5 text-left text-sm pointer-coarse:min-h-11",
          disabled
            ? "cursor-default text-fg-2/50"
            : "text-fg-1/80 hover:text-fg-1",
          activePath === node.path && "text-fg-1",
        )}
      >
        <span className="w-3.5 shrink-0" />
        {icon?.(node, false) ?? <FileIcon className="h-4 w-4 shrink-0" />}
        <span className="truncate">{node.name}</span>
        {nameEnd?.(node)}
      </button>
      {rowEnd?.(node)}
      {more}
    </div>
  );
}

export interface FileTreeProps<N extends TreeNode> {
  nodes: N[];
  /** Highlighted row. */
  activePath?: string | null;
  /**
   * Open down to this path. When it CHANGES the tree collapses and re-opens
   * only its ancestors; when the nodes refresh under the same value the user's
   * own toggles are kept.
   */
  reveal?: string | null;
  /** Reveal without the collapse: a change opens the target's ancestors and
   *  leaves every other toggle exactly as the user left it. For a tree that
   *  must remember where it was — a phone layout leaves the tree for the
   *  selected note and comes back, and the reset would fold everything.
   *  Off by default: the collapse is what a project switch wants. */
  additiveReveal?: boolean;
  /** Own the expansion instead of letting the tree keep it: pass the map and
   *  apply every `onOpenChange` back into it. For remembering folds across
   *  reloads, which only the app can do — it knows where state may be kept.
   *  Both or neither: `open` without the callback is a frozen tree. */
  open?: Record<string, boolean>;
  onOpenChange?: (open: Record<string, boolean>) => void;
  /** Pinned into place above the tree, outside its scroll. */
  header?: ReactNode;
  /** Where a drop onto empty space lands, and what the background menu targets. */
  rootPath?: string;
  rootLabel?: string;
  /** A single top-level node draws not at all — its OWN children take its place, one depth shallower. */
  collapseSingleRoot?: boolean;
  actions?: TreeAction<N>[];
  onOpen?: (node: N) => void;
  /** Folder rows this accepts are ALSO openable: the chevron folds them, the name calls `onOpen`.
   *  For a folder that is one thing rather than a place — a module, which holds its assets and is
   *  edited as a whole. Omit and every folder row folds on click, which is the default. */
  opensOnName?: (node: N) => boolean;
  /** Drop OS files into a folder. Omit and file drags are refused. FLAT: a dropped folder
   *  never reaches this, because `dataTransfer.files` cannot carry one. */
  onDropFiles?: (dir: string, files: File[]) => void;
  /** The same drop, with the FOLDERS kept — each file paired with its path inside what was
   *  dropped. Wins over `onDropFiles` when both are given; see lib/droppedEntries.ts. */
  onDropTree?: (dir: string, files: DroppedFile[]) => void;
  /** Move a row into a folder. Omit and rows aren't draggable. */
  onMove?: (from: string, toDir: string) => void;
  /** Which rows `onMove` may drag; omit and every row can be. Folders still take drops either way. */
  canMove?: (node: N) => boolean;
  /** Trailing widget on a row (lanes's "open project", calepin's badges). */
  rowEnd?: (node: N) => ReactNode;
  /** Something RIGHT AFTER the name, inside the row's button — a second, quieter name (st0's module label). */
  nameEnd?: (node: N) => ReactNode;
  /** Override the default folder/file icons. */
  icon?: (node: N, open: boolean) => ReactNode;
  /** Muted and not openable, but still right-clickable. */
  isDisabled?: (node: N) => boolean;
  /** The app's own file-drag test, when "does this carry files" isn't enough. */
  acceptsFileDrop?: (e: React.DragEvent) => boolean;
  /** Where the menu's prompts and confirms are asked; required, since an action that asks needs somewhere to. */
  ask: TreeAsk;
  /** Given, a row with actions also shows a ⋮ button named this, and a touch long-press opens its menu. */
  rowMenuLabel?: string;
  className?: string;
}

export function FileTree<N extends TreeNode>({
  nodes,
  activePath,
  reveal,
  additiveReveal = false,
  open: controlledOpen,
  onOpenChange,
  header,
  rootPath = "",
  rootLabel,
  collapseSingleRoot,
  actions = [],
  onOpen,
  opensOnName,
  onDropFiles,
  onDropTree,
  onMove,
  canMove,
  rowEnd,
  nameEnd,
  icon,
  isDisabled,
  acceptsFileDrop,
  ask,
  rowMenuLabel,
  className,
}: FileTreeProps<N>) {
  const acceptsFiles = acceptsFileDrop ?? defaultAcceptsFiles;

  // Expansion per folder. Re-seeded only when `reveal` itself changes. When
  // the caller owns the map, every write goes through onOpenChange instead —
  // one applyOpen so the reveal logic never knows which mind it is in.
  const [uncontrolledOpen, setUncontrolledOpen] = useState<
    Record<string, boolean>
  >({});
  const open = controlledOpen ?? uncontrolledOpen;
  const openRef = useRef(open);
  openRef.current = open;
  const controlled = controlledOpen !== undefined;
  const applyOpen = (
    updater: (o: Record<string, boolean>) => Record<string, boolean>,
  ) => {
    if (!controlled) return setUncontrolledOpen(updater);
    const next = updater(openRef.current);
    if (next !== openRef.current) onOpenChange?.(next);
  };
  // The reveal effect reaches it through a ref: applyOpen is rebuilt per
  // render, and listing it as a dependency would rerun the effect constantly.
  const applyOpenRef = useRef(applyOpen);
  applyOpenRef.current = applyOpen;
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const prevReveal = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const anc = ancestorsOf(reveal);
    if (!additiveReveal && prevReveal.current !== reveal) {
      prevReveal.current = reveal;
      const next: Record<string, boolean> = {};
      const visit = (list: TreeNode[]) => {
        for (const n of list)
          if (n.dir) {
            next[n.path] = anc.has(n.path);
            if (n.children) visit(n.children);
          }
      };
      visit(nodes);
      applyOpenRef.current(() => next);
      return;
    }
    if (!anc.size) return;
    // Same target, tree refreshed: keep it revealed without discarding the user's toggles.
    applyOpenRef.current((o) => {
      let changed = false;
      const next = { ...o };
      for (const p of anc)
        if (!next[p]) {
          next[p] = true;
          changed = true;
        }
      return changed ? next : o;
    });
  }, [reveal, nodes, additiveReveal]);

  const toggle = (path: string) =>
    applyOpen((o) => ({ ...o, [path]: !o[path] }));

  // The open menu: its target and where to draw it; the questions go through `ask`.
  const [menu, setMenu] = useState<{
    target: TreeTarget<N>;
    x: number;
    y: number;
  } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  const offers = (target: TreeTarget<N>) =>
    actions.some((a) => a.when?.(target) ?? true);

  const openAt = (target: TreeTarget<N>, x: number, y: number) => {
    // Kept on screen: a ⋮ at the right edge of a phone would else push the menu out of it.
    const left = Math.max(4, Math.min(x, window.innerWidth - 184));
    setMenu({ target, x: left, y });
  };

  const openMenu = (target: TreeTarget<N>, e: React.MouseEvent) => {
    // Never an empty menu — if nothing applies, let the browser's own menu through.
    if (!offers(target)) return;
    e.preventDefault();
    openAt(target, e.clientX, e.clientY);
  };

  const nodeTarget = (node: N): TreeTarget<N> => ({
    node,
    path: node.path,
    name: node.name,
    dir: !!node.dir,
    root: false,
  });
  const onContext = (node: N, e: React.MouseEvent) =>
    openMenu(nodeTarget(node), e);
  const hasMenu = (node: N) => offers(nodeTarget(node));
  const onMenuAt = (node: N, x: number, y: number) =>
    openAt(nodeTarget(node), x, y);
  const rootTarget: TreeTarget<N> = {
    node: null,
    path: rootPath,
    name: rootLabel ?? rootPath,
    dir: true,
    root: true,
  };

  // A lone top-level node is almost always a caller's own wrapping row — draw its children instead.
  const rootNodes: N[] =
    collapseSingleRoot && nodes.length === 1
      ? ((nodes[0].children as N[] | undefined) ?? [])
      : nodes;

  return (
    <div
      className={cn(
        "h-full overflow-auto py-1",
        // The root drop takes empty space and top-level rows; ring the pane so it reads as a target.
        dropTarget === rootPath &&
          dropTarget !== null &&
          "ring-2 ring-inset ring-primary/60",
        className,
      )}
      onContextMenu={(e) => {
        // The background only: a right-click on a row is that row's, and it stops propagating first.
        if (e.target !== e.currentTarget) return;
        openMenu(rootTarget, e);
      }}
      onDragEnter={(e) => {
        if (!acceptsFiles(e) && draggedPath(e) === null) return;
        e.preventDefault();
      }}
      onDragOver={(e) => {
        const moving = draggedPath(e);
        if (moving !== null && !onMove) return;
        if (
          moving === null &&
          !(acceptsFiles(e) && (onDropTree ?? onDropFiles))
        )
          return;
        e.preventDefault();
        e.dataTransfer.dropEffect = moving === null ? "copy" : "move";
        setDropTarget(rootPath);
      }}
      onDragLeave={(e) => {
        // Clear only when the pointer really left the pane — a move between children keeps relatedTarget inside.
        if (
          !e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)
        )
          setDropTarget(null);
      }}
      onDrop={(e) => {
        const moving = draggedPath(e);
        if (moving !== null) {
          if (!onMove) return;
          e.preventDefault();
          setDropTarget(null);
          onMove(moving, rootPath);
          return;
        }
        if (!acceptsFiles(e) || !(onDropTree ?? onDropFiles)) return;
        e.preventDefault();
        setDropTarget(null);
        dropInto(rootPath, e, onDropTree, onDropFiles);
      }}
    >
      {header}

      {rootNodes.map((n) => (
        <Row
          key={n.path}
          node={n}
          depth={0}
          rootPath={rootPath}
          activePath={activePath}
          open={open}
          dropTarget={dropTarget}
          onToggle={toggle}
          onOpen={onOpen}
          opensOnName={opensOnName}
          onDropTarget={setDropTarget}
          onDropFiles={onDropFiles}
          onDropTree={onDropTree}
          onMove={onMove}
          canMove={canMove}
          onContext={onContext}
          menuLabel={rowMenuLabel}
          hasMenu={hasMenu}
          onMenuAt={onMenuAt}
          acceptsFiles={acceptsFiles}
          icon={icon}
          isDisabled={isDisabled}
          rowEnd={rowEnd}
          nameEnd={nameEnd}
        />
      ))}

      {menu && (
        <TreeMenu
          target={menu.target}
          x={menu.x}
          y={menu.y}
          actions={actions}
          ask={ask}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}
