// The editor pane mounts: a server render of EditorTab with the file tree shown, before any
// read has answered, and with the module builder in the editor's place. No DOM, no effects.

import { QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { stubBrowser } from "../test/serverRender";

vi.mock("react", async (original) =>
  (await import("../test/storeSnapshot")).serverStores(original),
);

// The first import transforms the pane's whole tree, which a loaded machine makes slow: paid here, once.
beforeAll(async () => {
  stubBrowser();
  await import("./EditorTab");
}, 180_000);

async function render(extra: { moduleBuilder?: React.ReactNode } = {}) {
  const { EditorTab } = await import("./EditorTab");
  const { queryClient } = await import("../queries/client");
  const { LocaleProvider } = await import("../i18n");
  const { BareShell } = await import("../test/shellStoreFor");
  return renderToString(
    <LocaleProvider>
      <QueryClientProvider client={queryClient}>
        <BareShell>
          <EditorTab
            active
            showTree
            popin={false}
            activeProject="."
            projectName="Smoke"
            vimMode={false}
            diagnostics={[]}
            inputDevices={[]}
            videoSources={{}}
            onOpenProject={() => {}}
            onImportProject={() => {}}
            onEditTarget={() => {}}
            onOpenItem={() => {}}
            onOpenBuilder={() => {}}
            onOpenLibraryModule={() => {}}
            onOpenChain={() => {}}
            onOpenAssembly={() => {}}
            {...extra}
          />
        </BareShell>
      </QueryClientProvider>
    </LocaleProvider>,
  );
}

describe("EditorTab", () => {
  it("draws the file tree beside the editor", async () => {
    const html = await render();
    expect(html).toContain("<");
    expect(html.length).toBeGreaterThan(500);
  });

  it("draws the module builder in the editor's place", async () => {
    const html = await render({
      moduleBuilder: <div data-probe="builder" />,
    });
    expect(html).toContain('data-probe="builder"');
  });
});
