// The shell mounts: a server render (no DOM here, so no effects) of App as ProjectGate draws it,
// with a project that declares every surface. It proves the render path and the hooks' order run.

import { QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { stubBrowser } from "./test/serverRender";
import { SONG } from "./test/songDoc";

vi.mock("react", async (original) =>
  (await import("./test/storeSnapshot")).serverStores(original),
);

vi.mock("./hooks/useSurfaces", () => {
  const surface = (type: string, layout: string) => ({
    id: type,
    surface: { type, layout, mapping: {} },
  });
  const state = {
    surfaces: [
      surface("timeline", "split"),
      surface("turntables", "split"),
      surface("viewport", "floating"),
    ],
    diagnostics: [],
  };
  return { useSurfaces: () => state };
});

// The first import transforms the pane's whole tree, which a loaded machine makes slow: paid here, once.
beforeAll(async () => {
  stubBrowser();
  await import("./App");
}, 180_000);

async function render(): Promise<string> {
  const { default: App } = await import("./App");
  const { queryClient, SHELL_SCOPE } = await import("./queries/client");
  const { LocaleProvider } = await import("./i18n");
  queryClient.setQueryData(["projectDoc", SHELL_SCOPE, 0], SONG);
  return renderToString(
    <LocaleProvider>
      <QueryClientProvider client={queryClient}>
        <StaticRouter location="/">
          <App
            engineUrl={async () => "ws://127.0.0.1:1"}
            userEmail="a@b.c"
            onQuitWorkspace={() => {}}
          />
        </StaticRouter>
      </QueryClientProvider>
    </LocaleProvider>,
  );
}

describe("App", () => {
  it("renders the shell, its header and every declared pane", async () => {
    const html = await render();
    expect(html).toContain('data-layout="');
    for (const lane of ["kick", "bass", "Drums"]) expect(html).toContain(lane);
    expect(html).toContain("--k7-float-bottom");
  });
});
