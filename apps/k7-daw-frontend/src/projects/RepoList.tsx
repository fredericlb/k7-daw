// RepoList.tsx — the account's workspaces and their projects: the Home top bar (title, New, More), then the
// workspace cards (ProjectsTable.tsx), "On your other devices" at their foot, or what stands in for them when there is
// nothing to list. Presentational — the section holds the async and this file draws. See ../../docs/projects.md.

import type { ProjectShape } from "@studio/k7-wasm/types";
import { Button } from "@studio/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@studio/ui/dropdown-menu";
import { EmptyState } from "@studio/ui/empty-state";
import {
  Folder,
  GitBranch,
  HardDrive,
  Plus,
  Search,
  ServerOff,
} from "@studio/ui/icons";
import { Input } from "@studio/ui/input";
import { Loading } from "@studio/ui/spinner";
import type { AccountWorkspace, RepoProject } from "@studio/web-protocol";
import { byPeople, byPeoplePath } from "@studio/web-protocol/tree";
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { ErrorNote, type Failure } from "../components/ErrorNote";
import { useGitTransport } from "../git/GitContext";
import { lockSentence } from "../git/gitLock";
import { openClone } from "../git/gitPages";
import { OtherDevices } from "../git/OtherDevices";
import { useMergingWorkspaces } from "../git/useMergingWorkspaces";
import { parts } from "../i18nParts";
import { m } from "../paraglide/messages.js";
import { SETTINGS_ROUTE } from "./api";
import { NewWorkspace } from "./NewWorkspace";
import { PAGE_COLUMN, PageHeader } from "./PageFrame";
import { ProjectsMenu, useShowExamples } from "./ProjectsMenu";
import { isExamples, ProjectsTable, projectsCount } from "./ProjectsTable";

/** The account's workspaces in the order the page lists them: for people, Examples last, each one's projects by path (../../docs/listOrder.md). */
export const pageOrder = (all: AccountWorkspace[]): AccountWorkspace[] =>
  all
    .map((w) => ({
      ...w,
      projects: [...w.projects].sort((a, b) => byPeoplePath(a.path, b.path)),
    }))
    .sort(
      (a, b) =>
        Number(isExamples(a)) - Number(isExamples(b)) ||
        byPeople(a.name, b.name),
    );

/** …and the same for workspaces, in the heading's summary. */
const workspacesCount = (n: number): string =>
  (n === 1 ? m["repos.workspaces.one"] : m["repos.workspaces.other"])({ n });

/** The filter field shows from this many projects on. */
const FILTER_FROM = 6;

/** The workspaces left once `query` has picked: a project by its path, a workspace by its name (then all its projects). */
function filterWorkspaces(
  all: AccountWorkspace[],
  query: string,
): AccountWorkspace[] {
  const q = query.trim().toLowerCase();
  if (!q) return all;
  return all.flatMap((w) => {
    if (w.name.toLowerCase().includes(q)) return [w];
    const projects = w.projects.filter((p) => p.path.toLowerCase().includes(q));
    return projects.length ? [{ ...w, projects }] : [];
  });
}

/** The line under the examples while no workspace is the user's own. */
export function OwnInvitation({ children }: { children: ReactNode }) {
  return (
    <section
      aria-label={m["repos.ownTitle"]()}
      className="flex flex-col gap-2 px-1"
    >
      <p className="type-secondary text-fg-2">{m["repos.ownInvite"]()}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}

export function RepoList({
  workspaces,
  busy,
  error,
  notice = null,
  hasFileService,
  onCreateWorkspace,
  onOpen,
  blocked,
  blockedWorkspace,
  onDropProject,
  onCreate,
  onDelete,
  onRemoveWorkspace,
  onCopy,
  onRename,
  projectHref,
  workspaceHref,
  onChanged,
  lookingForFiles = false,
}: {
  workspaces: AccountWorkspace[];
  busy: boolean;
  error: Failure | null;
  /** A warning in plain words, drawn amber rather than as an error. */
  notice?: string | null;
  hasFileService: boolean;
  /** Still asking for the file service: the list comes once it answers, so a spinner, not a refusal. */
  lookingForFiles?: boolean;
  /** A workspace of one's own, made on the server with nothing in it. */
  onCreateWorkspace: (
    workspace: string,
    onStep: (s: string) => void,
  ) => Promise<void>;
  onOpen: (ws: AccountWorkspace) => void;
  /** Why create and delete are impossible, or "" — both go through the file service, which is also what READS this list (../../docs/projects.md). */
  blocked: string;
  /** What stops a workspace being MADE, on top of `blocked` — the account's library, which everything in one resolves through. */
  blockedWorkspace: string;
  /** Files dropped ON a row: everything dropped, since which one is importable — and what to say
   *  when none is — belongs with the state that can report it (apps/k7-daw-backend/docs/import.md). */
  onDropProject: (ws: AccountWorkspace, files: File[]) => void;
  onCreate: (
    ws: AccountWorkspace,
    folder: string,
    onStep: (s: string) => void,
    /** `arrangement`, `mix` or `video`. See NewProject. */
    shape: ProjectShape,
  ) => Promise<void>;
  onDelete: (
    ws: AccountWorkspace,
    project: RepoProject,
    onStep: (s: string) => void,
  ) => Promise<void>;
  /** Rename a project's folder in place. */
  onRename: (
    ws: AccountWorkspace,
    project: RepoProject,
    folder: string,
    onStep: (s: string) => void,
  ) => Promise<void>;
  /** Copy a project into ANOTHER workspace. */
  onCopy: (
    ws: AccountWorkspace,
    project: RepoProject,
    to: AccountWorkspace,
    folder: string,
    onStep: (s: string) => void,
  ) => Promise<void>;
  /** A project's address in ITS app — an address and not an action: the row is a link, opening in a new tab. */
  projectHref: (ws: AccountWorkspace, project: RepoProject) => string;
  /** …and where the WORKSPACE opens, for a row that has no project to link to yet. */
  workspaceHref: (ws: AccountWorkspace) => string;
  /** Delete a whole workspace — the folder and everything in it. */
  onRemoveWorkspace: (ws: AccountWorkspace) => Promise<void>;
  /** After a revocation, so the page re-reads without waiting for the poll. */
  onChanged: () => void;
}) {
  // Examples is listed when the ⋮ says so, by default only while nothing of one's own is.
  const hasOwn = workspaces.some((w) => !isExamples(w));
  const [chosenExamples, setShowExamples] = useShowExamples(hasOwn);
  // Examples cannot be hidden while it is all there is: the page would be blank.
  const showExamples = chosenExamples || !hasOwn;
  // A workspace waiting for a merge's choices takes no write from the home page (docs/git.md).
  const merges = useMergingWorkspaces(
    useGitTransport(),
    workspaces.map((w) => w.name),
  );
  const refuse = (name: string): Promise<never> | null =>
    merges.merging(name) ? Promise.reject(new Error(lockSentence())) : null;
  const listed = workspaces.filter((w) => showExamples || !isExamples(w));
  const projectTotal = listed.reduce((n, w) => n + w.projects.length, 0);
  // The filter appears once the list is long enough to need it; a workspace's own name keeps all its projects.
  const [query, setQuery] = useState("");
  const filtering = projectTotal >= FILTER_FROM;
  const ordered = filterWorkspaces(pageOrder(listed), filtering ? query : "");
  const createIn = (
    name: string,
    folder: string,
    onStep: (s: string) => void,
    shape: ProjectShape,
  ) => {
    const w = workspaces.find((x) => x.name === name);
    if (!w) return Promise.reject(new Error(name));
    return refuse(w.name) ?? onCreate(w, folder, onStep, shape);
  };
  // The New menu's dialog lives here: a menu unmounts its items on select, and a dialog inside would go with them.
  const [making, setMaking] = useState(false);
  const newBlocked = blockedWorkspace;
  // The act itself, on the spot: the menu has the same items, but an empty page is read from its middle.
  const starters = (
    <>
      <NewWorkspace
        primary
        blocked={blockedWorkspace}
        onCreate={onCreateWorkspace}
      />
      <Button
        variant="glass"
        disabled={Boolean(blocked)}
        title={blocked || m["git.cloneHint"]()}
        onClick={() => openClone()}
      >
        <GitBranch />
        {m["git.clone"]()}
      </Button>
    </>
  );
  return (
    <div className={PAGE_COLUMN}>
      <PageHeader
        title={m["home.projects"]()}
        summary={
          listed.length > 0
            ? `${projectsCount(projectTotal)} · ${workspacesCount(listed.length)}`
            : undefined
        }
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="glass"
                  size="icon"
                  title={m["home.newMenu"]()}
                  aria-label={m["home.newMenu"]()}
                >
                  <Plus className="size-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" aria-label={m["home.new"]()}>
                <DropdownMenuItem
                  disabled={Boolean(newBlocked)}
                  disabledReason={newBlocked || undefined}
                  title={newBlocked || m["ws.newHint"]()}
                  onSelect={() => setMaking(true)}
                >
                  <HardDrive />
                  {m["ws.new"]()}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={Boolean(blocked)}
                  disabledReason={blocked || undefined}
                  title={blocked || m["git.cloneHint"]()}
                  onSelect={() => openClone()}
                >
                  <GitBranch />
                  {m["git.clone"]()}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ProjectsMenu
              showExamples={showExamples}
              onShowExamples={setShowExamples}
              pinned={!hasOwn}
            />
          </>
        }
      />
      <NewWorkspace
        blocked={blockedWorkspace}
        onCreate={onCreateWorkspace}
        shown={making}
        onShown={setMaking}
      />

      {error && <ErrorNote failure={error} />}
      {notice && (
        <p className="rounded-xl border border-(--k7-warn-line) bg-(--k7-warn-fill) px-3 py-2 text-warn text-xs">
          {notice}
        </p>
      )}

      {lookingForFiles ? (
        // The file service boots after the page on a phone: its first silence is not a refusal (docs/projects.md).
        <div className="type-secondary text-fg-2">
          <Loading label={m["common.loading"]()} />
        </div>
      ) : !hasFileService ? (
        // With no file service there is no list, and an empty one would read as a new account.
        <EmptyState glyph={<ServerOff />} title={m["repos.noFilesTitle"]()}>
          {parts((h) => m["repos.noFilesAside"](h), {
            settings: (
              <Link to={SETTINGS_ROUTE} className="underline">
                {m["repos.settingsWord"]()}
              </Link>
            ),
          })}
        </EmptyState>
      ) : workspaces.length === 0 && busy ? (
        <div className="type-secondary text-fg-2">
          <Loading label={m["common.loading"]()} />
        </div>
      ) : workspaces.length === 0 && error ? null : workspaces.length === 0 ? (
        // A list that could not be read is no empty one: the headline above says so, and the poll asks again.
        <EmptyState
          glyph={<Folder />}
          title={m["repos.emptyTitle"]()}
          actions={starters}
        >
          {m["repos.empty"]()}
        </EmptyState>
      ) : (
        <>
          {filtering && (
            <div className="relative">
              <Search
                className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3.5 size-5 text-fg-3"
                aria-hidden
              />
              <Input
                type="search"
                className="pl-11"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={m["repos.filter"]()}
                aria-label={m["repos.filter"]()}
              />
            </div>
          )}
          {filtering && query.trim() && ordered.length === 0 && (
            <p role="status" className="type-secondary text-fg-2">
              {m["repos.filterNone"]({ query: query.trim() })}
            </p>
          )}
          <ProjectsTable
            workspaces={ordered}
            blocked={blocked}
            onOpen={onOpen}
            onDropProject={onDropProject}
            locked={(w) => merges.merging(w.name)}
            createIn={createIn}
            onDelete={(w, p, step) => refuse(w.name) ?? onDelete(w, p, step)}
            onRename={(w, p, f, step) =>
              refuse(w.name) ?? onRename(w, p, f, step)
            }
            onCopy={(w, p, to, f, step) =>
              refuse(to.name) ?? onCopy(w, p, to, f, step)
            }
            projectHref={projectHref}
            workspaceHref={workspaceHref}
            onRemoveWorkspace={onRemoveWorkspace}
            onChanged={onChanged}
          />
          {/* First run: under the examples, which the count lists as a workspace, a small invitation to make one's own. */}
          {!hasOwn && <OwnInvitation>{starters}</OwnInvitation>}
        </>
      )}

      {/* The workspaces added on the person's other devices, which git can bring here. */}
      {hasFileService && (
        <OtherDevices
          local={workspaces.map((w) => w.name)}
          blocked={blocked}
          onChanged={onChanged}
        />
      )}
    </div>
  );
}
