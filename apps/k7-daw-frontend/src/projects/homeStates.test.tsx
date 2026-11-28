// What the home side says for a first run, for a library pinned to its draft, and for a gate with no engine.

import type { AccountLibrary, AccountWorkspace } from "@studio/web-protocol";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { NoEngine } from "../components/NoEngine";
import { LocaleProvider } from "../i18n";
import { PinRow } from "./LibraryPins";
import { RepoList } from "./RepoList";

const examples = {
  name: "Examples",
  isSingleProject: false,
  projects: [],
} as unknown as AccountWorkspace;

const list = (workspaces: AccountWorkspace[]) =>
  renderToStaticMarkup(
    <LocaleProvider>
      <MemoryRouter>
        <RepoList
          workspaces={workspaces}
          busy={false}
          error={null}
          hasFileService
          onCreateWorkspace={async () => {}}
          onOpen={() => {}}
          blocked=""
          blockedWorkspace=""
          onDropProject={() => {}}
          onCreate={async () => {}}
          onDelete={async () => {}}
          onRemoveWorkspace={async () => {}}
          onCopy={async () => {}}
          onRename={async () => {}}
          projectHref={() => "#"}
          workspaceHref={() => "#"}
          onChanged={() => {}}
        />
      </MemoryRouter>
    </LocaleProvider>,
  );

describe("the home page with only the examples", () => {
  it("counts them and invites under them, with no empty state", () => {
    const html = list([examples]);
    expect(html).toContain("1 workspace");
    expect(html).not.toContain("No workspace yet");
    const invite = html.indexOf("No workspace of your own yet");
    expect(invite).toBeGreaterThan(html.indexOf("Examples"));
  });

  it("keeps the empty state for a page with no workspace at all", () => {
    expect(list([])).toContain("No workspace yet");
  });

  it("folds the service's text under the headline of a failed read", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RepoList
          {...({} as Parameters<typeof RepoList>[0])}
          workspaces={[]}
          busy={false}
          hasFileService
          blocked=""
          blockedWorkspace=""
          error={{
            title: "Could not list your workspaces",
            detail: "file service: no code root",
          }}
          onChanged={() => {}}
        />
      </MemoryRouter>,
    );
    expect(html).toMatch(
      /Could not list your workspaces.*<details.*file service: no code root.*<\/details>/s,
    );
    expect(html).not.toContain("No workspace yet");
  });
});

const k7: AccountLibrary = {
  name: "k7-core",
  present: true,
  versions: [{ version: 8, requires: 1 }],
};

const pin = (pinned: number | "draft") =>
  renderToStaticMarkup(
    <PinRow
      workspace="songs"
      library={k7}
      pinned={pinned}
      busy={false}
      onUpgrade={() => {}}
    />,
  );

describe("a library pin", () => {
  it("says what a draft is, and never calls it the newest version", () => {
    const html = pin("draft");
    expect(html).toContain("@k7-core plays the draft");
    expect(html).toContain("unpublished copy");
    expect(html).not.toContain("vdraft");
    expect(html).not.toContain("On the newest version");
  });

  it("offers an upgrade behind the newest, and says so at the newest", () => {
    expect(pin(7)).toContain("Upgrade");
    expect(pin(8)).toContain("On the newest version");
  });
});

describe("the gate with no engine", () => {
  it("offers the engine settings and the way back beside Refresh", () => {
    const html = renderToStaticMarkup(
      <NoEngine onRefresh={() => {}} projectsHref="/" />,
    );
    for (const label of ["Refresh", "Engine settings", "Back to Projects"])
      expect(html).toContain(label);
  });
});
