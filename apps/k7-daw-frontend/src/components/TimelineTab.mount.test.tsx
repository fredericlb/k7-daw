// The arrangement mounts: a server render of TimelineTab over a seeded document, so its rows,
// ruler and gutters are drawn the way the first commit draws them. No DOM, so no effects run.

import { QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { stubBrowser } from "../test/serverRender";
import { SONG } from "../test/songDoc";

vi.mock("react", async (original) =>
  (await import("../test/storeSnapshot")).serverStores(original),
);

// The first import transforms the pane's whole tree, which a loaded machine makes slow: paid here, once.
beforeAll(async () => {
  stubBrowser();
  await import("./TimelineTab");
}, 180_000);

async function render(): Promise<string> {
  const { TimelineTab } = await import("./TimelineTab");
  const { queryClient, SHELL_SCOPE } = await import("../queries/client");
  const { BareShell } = await import("../test/shellStoreFor");
  const { LocaleProvider } = await import("../i18n");
  queryClient.setQueryData(["projectDoc", SHELL_SCOPE, 0], SONG);
  return renderToString(
    <LocaleProvider>
      <QueryClientProvider client={queryClient}>
        <BareShell>
          <TimelineTab
            active
            rolling={false}
            takeStartBeat={0}
            takeCountInBeats={0}
            videoTracks={[]}
            onEditTarget={() => {}}
            onCaret={() => {}}
            onView={() => {}}
          />
        </BareShell>
      </QueryClientProvider>
    </LocaleProvider>,
  );
}

describe("TimelineTab", () => {
  it("draws the ruler, the group and each lane with its clip", async () => {
    const html = await render();
    for (const words of ["Drums", "kick", "bass", "Verse", "kick-loop"])
      expect(html).toContain(words);
    expect(html).toContain('data-lane-track="kick"');
    expect(html).toContain('data-lane-track="bass"');
  });
});
