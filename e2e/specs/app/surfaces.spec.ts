// surfaces.spec.ts — every archetype opens on the surface it is named for, and each surface DOES its job.
// The desk needs a song in the shared media library: the spec files one, generated here, under "E2E Artist".
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { Locator, Page } from "@playwright/test";
import type { FileService } from "../../src/files.ts";
import { FIXTURES_DIR, FIXTURES_WORKSPACE } from "../../src/fixtures.ts";
import { pane } from "../../src/nav.ts";
import { openPanel } from "../../src/panels.ts";
import { expect, type K7, TARGET, test } from "../../src/target.ts";
import { engineUp, play, transportBar, uncover } from "../../src/transport.ts";
import { watchPage } from "../../src/watch.ts";

const WORKSPACE = "E2E-surfaces";
const SONG = { title: "E2E Song" };
/** The record, as a set list line names it: a workspace path. */
const RECORD = `records/${SONG.title}.wav`;

test.describe.configure({ mode: "serial" });
// A new project is copied to the engine before Play is offered, which can take most of a minute.
test.setTimeout(120_000);

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const lane = (page: Page, name: string) => button(page, `mute ${name}`);
const viewport = (page: Page) => page.getByRole("dialog", { name: "Picture" });
// A project with no timeline records its output from the bar (apps/k7-daw-wasm/song/docs/outputRecording.md).
const recordButton = (page: Page) => button(page, "Record the output");

/** What each archetype draws on opening, and whether its bar offers a transport to roll. */
const ARCHETYPES: Record<
  string,
  { draws: (p: Page) => Promise<void>; transport: boolean }
> = {
  arrangement: {
    transport: true,
    draws: async (p) => {
      // Any lane, not one by name: the scaffold names its lane nodes, and that name is not this spec's to fix.
      await expect(
        p.getByRole("button", { name: /^mute / }).first(),
      ).toBeVisible();
      await expect(await pane(p, "Arrangement")).toBeVisible();
    },
  },
  mix: {
    transport: false,
    draws: async (p) => {
      await expect(button(p, "deck A")).toBeVisible();
      await expect(button(p, "deck B")).toBeVisible();
      await expect(
        p.getByRole("slider", { name: "crossfade between deck A and deck B" }),
      ).toBeVisible();
    },
  },
  video: {
    transport: true,
    draws: async (p) => {
      // The picture is a second compile of the folder, some seconds on a tablet after the project opens.
      await expect(lane(p, "main")).toBeVisible({ timeout: 30_000 });
      await expect(viewport(p)).toBeVisible();
    },
  },
  live: {
    transport: false,
    draws: async (p) => {
      await expect(recordButton(p)).toBeVisible({ timeout: 30_000 });
      await expect(await pane(p, "Arrangement")).toHaveCount(0);
    },
  },
  "live-video": {
    transport: false,
    draws: async (p) => {
      await expect(recordButton(p)).toBeVisible({ timeout: 30_000 });
      await expect(viewport(p)).toBeVisible();
    },
  },
};

/** Copies one fixture project into `workspace`, binaries uploaded, text written. */
async function copyFixture(
  files: FileService,
  project: string,
  workspace: string,
) {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const full = join(dir, n);
      return statSync(full).isDirectory() ? walk(full) : [full];
    });
  for (const file of walk(join(FIXTURES_DIR, project))) {
    const path = relative(FIXTURES_DIR, file).split("\\").join("/");
    if (path.endsWith(".wav") || path.endsWith(".mp4"))
      await files.upload(workspace, path, readFileSync(file));
    else await files.writeText(workspace, path, readFileSync(file, "utf8"));
  }
}

/** A mono 16-bit sine, long enough for a deck's needle to be seen moving. */
function sineWav(seconds: number, rate = 22050): Buffer {
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++)
    b.writeInt16LE(
      Math.round(8000 * Math.sin((2 * Math.PI * 220 * i) / rate)),
      44 + i * 2,
    );
  return b;
}

/** Puts the song among the workspace's files, where a set list names it by its path. */
async function fileSong(files: FileService) {
  await files.upload(WORKSPACE, RECORD, sineWav(20));
}

/** How much of an element's picture is lit, read off a screenshot decoded in the page. */
async function lit(
  page: Page,
  el: Locator,
): Promise<{ lit: number; colours: number }> {
  const png = (await el.screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    // The suite compiles without the DOM lib, so the two browser APIs used are typed here.
    const g = globalThis as unknown as {
      createImageBitmap(b: Blob): Promise<{ width: number; height: number }>;
      OffscreenCanvas: new (
        w: number,
        h: number,
      ) => {
        getContext(k: "2d"): {
          drawImage(i: unknown, x: number, y: number): void;
          getImageData(
            x: number,
            y: number,
            w: number,
            h: number,
          ): { data: Uint8ClampedArray };
        };
      };
    };
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bmp = await g.createImageBitmap(
      new Blob([bytes], { type: "image/png" }),
    );
    const ctx = new g.OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    const colours = new Set<number>();
    let on = 0;
    for (let i = 0; i < d.length; i += 4) {
      colours.add(
        ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4),
      );
      if (Math.max(d[i], d[i + 1], d[i + 2]) > 60) on++;
    }
    return { lit: on / (d.length / 4), colours: colours.size };
  }, png);
}

/** Expects the viewport's canvas to carry a picture: mostly lit, and in more than a few colours. */
async function expectPicture(page: Page) {
  const canvas = viewport(page).locator("canvas").first();
  // The canvas comes with the picture, the second compile: some seconds on a tablet.
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  // A WebView answers DevTools' capture with a dark frame (src/android.ts), so a phone's pixels are not readable here.
  if (TARGET === "android") return;
  await expect
    .poll(async () => (await lit(page, canvas)).lit, {
      message: "the viewport's canvas stayed dark",
      timeout: 15_000,
    })
    .toBeGreaterThan(0.2);
  expect((await lit(page, canvas)).colours, "distinct colours").toBeGreaterThan(
    8,
  );
}

async function openProject(
  k7: K7,
  workspace: string,
  project: string,
): Promise<Page> {
  const page = await k7.open(`/@local/${workspace}/${project}`);
  await engineUp(page);
  return page;
}

// Remade by the first test rather than a beforeAll: `k7` is a per-test fixture, and the tests run in order.
let fresh = false;
async function workspace(k7: K7): Promise<FileService> {
  const files = await k7.files();
  if (!fresh) {
    await files.removeWorkspace(WORKSPACE);
    await files.createWorkspace(WORKSPACE);
    fresh = true;
  }
  return files;
}

for (const [shape, { draws, transport }] of Object.entries(ARCHETYPES)) {
  test(`a new ${shape} project opens on its surface${transport ? " and plays" : ""}`, async ({
    k7,
  }) => {
    const files = await workspace(k7);
    const { project } = await files.createProject(
      WORKSPACE,
      shape,
      `${shape}.k7`,
    );
    const page = await openProject(k7, WORKSPACE, project);
    const watch = watchPage(page);
    await draws(page);
    if (transport) {
      await play(page, 90_000);
      await uncover(page);
      await transportBar(page)
        .getByRole("button", { name: "Stop", exact: true })
        .click();
    } else {
      // A desk or a rig has no song position, so the bar drops Play rather than offer a dead one.
      await expect(
        transportBar(page).getByRole("button", { name: "Play" }),
      ).toHaveCount(0);
    }
    watch.assertClean();
  });
}

const SET = "set.k7";
const DESK = `${SET}/surfaces/desk.k7x`;

/** A set whose desk names a playlist holding the one record. */
async function makeSet(k7: K7): Promise<void> {
  const files = await workspace(k7);
  await fileSong(files);
  await files.createProject(WORKSPACE, "mix", SET);
  const desk = await files.readText(WORKSPACE, DESK);
  expect(desk, "the scaffold leaves a playlist line to uncomment").toContain(
    '// playlist("ete-2026")',
  );
  await files.writeText(
    WORKSPACE,
    DESK,
    desk.replace('// playlist("ete-2026")', 'playlist("e2e-set")'),
  );
  await files.writeText(
    WORKSPACE,
    "_playlists/e2e-set.k7x",
    `title("E2E set")\nitems([${JSON.stringify(RECORD)}])\n`,
  );
}

/** Puts the set's song on deck A from the browser the record's label opens. */
async function putOnDeckA(page: Page) {
  await button(page, "deck A").click();
  const browser = page.getByRole("dialog", { name: "Deck A" });
  await expect(browser.getByTestId("set-count")).toHaveText(
    "1 song in the set",
  );
  // A page wider than the screen makes a phone lay its dialogs out in a bigger viewport, where a tap misses the row.
  const width = await page.evaluate(() => {
    // The suite compiles without the DOM lib, so the one element read is typed here.
    const root = (
      globalThis as unknown as {
        document: {
          documentElement: { scrollWidth: number; clientWidth: number };
        };
      }
    ).document.documentElement;
    return [root.scrollWidth, root.clientWidth];
  });
  expect(
    width[0],
    "the desk widens the page past the screen",
  ).toBeLessThanOrEqual(width[1]);
  const row = browser.getByRole("button", { name: new RegExp(SONG.title) });
  // A row is listed for every line of the set, and enabled only once its audio file is in the workspace.
  await expect(row, "the filed song is not playable here").toBeEnabled();
  await row.click();
  await expect(browser).toBeHidden();
}

test("a set's song goes on a deck, and the crossfader moves", async ({
  k7,
}) => {
  await makeSet(k7);
  const page = await openProject(k7, WORKSPACE, SET);
  await putOnDeckA(page);
  // The label names the record, and the deck's start button wakes up.
  await expect(
    page.getByText(SONG.title, { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^start deck A/ }),
  ).toBeEnabled();
  await expect(page.getByText("nothing loaded", { exact: true })).toHaveCount(
    1,
  );
  const fader = page.getByRole("slider", {
    name: "crossfade between deck A and deck B",
  });
  await expect(fader).toHaveValue("0.5");
  await fader.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect(fader).toHaveValue("0.55");
});

// Run in the page (the suite compiles without the DOM lib): every pair of the shell's and the desk's controls whose visible boxes cross.
const CROSSED = `(() => {
  const desk = document.querySelector('[data-testid="turntables-desk"]');
  const seen = (e) => {
    let { left, top, right, bottom } = e.getBoundingClientRect();
    for (let p = e.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const r = p.getBoundingClientRect();
      left = Math.max(left, r.left); top = Math.max(top, r.top);
      right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom);
    }
    return { left, top, right, bottom };
  };
  const name = (e) => e.getAttribute("aria-label") || e.getAttribute("title") || e.textContent;
  const all = [...document.querySelectorAll('button, input[type="range"], [role="slider"]')]
    .filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== "hidden");
  const found = [];
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    if ((!desk.contains(a) && !desk.contains(b)) || a.contains(b) || b.contains(a)) return;
    const x = seen(a), y = seen(b);
    if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1)
      found.push(name(a) + " / " + name(b));
  }));
  return found;
})()`;

test("no control of the desk lies under another, at any size", async ({
  k7,
}) => {
  const page = await openProject(k7, WORKSPACE, SET);
  for (const [width, height, tabbed] of [
    [375, 812, 3],
    [768, 1024, 3],
    [1024, 768, 0],
    [800, 600, 3],
    [1440, 900, 0],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByTestId("turntables-desk")).toBeVisible();
    // A narrow desk shows one deck or the mixer at a time, each under its tab; waited for, a resize landing a frame later.
    const tabs = page.getByTestId("turntables-desk").getByRole("tab");
    await expect(tabs).toHaveCount(tabbed);
    for (let i = 0; i < Math.max(1, tabbed); i++) {
      if (tabbed) await tabs.nth(i).click();
      await expect
        .poll(() => page.evaluate(CROSSED), {
          message: `${width}x${height}, tab ${i}`,
        })
        .toEqual([]);
    }
  }
});

test("at a phone's width each deck and the mixer answer a tap", async ({
  k7,
}) => {
  const page = await openProject(k7, WORKSPACE, SET);
  await page.setViewportSize({ width: 390, height: 844 });
  // A trial click runs the actionability checks, including that nothing else covers the point, and presses nothing.
  for (const deck of ["A", "B"]) {
    await page.getByRole("tab", { name: `deck ${deck}`, exact: true }).click();
    await button(page, `deck ${deck}`).click({ trial: true });
  }
  await page.getByRole("tab", { name: "mixer", exact: true }).click();
  for (const deck of ["A", "B"])
    await page
      .getByRole("slider", { name: `deck ${deck}'s level` })
      .click({ trial: true });
});

test("a record on deck A plays", async ({ k7 }) => {
  const page = await openProject(k7, WORKSPACE, SET);
  await putOnDeckA(page);
  await page.getByRole("button", { name: /^start deck A/ }).click();
  await expect(
    page.getByRole("button", { name: /^stop deck A/ }),
  ).toHaveAttribute("aria-pressed", "true");
  // The needle is drawn on a canvas, so a meter's title says the record sounds; a refused one never would.
  await expect(
    page
      .getByTestId("deck-meter")
      .and(page.getByTitle(/^(level|output) -?\d+\.\d dB/))
      .first(),
  ).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByText(/outside the folders this engine reads/),
  ).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "Some sounds could not be loaded" }),
  ).toHaveCount(0);
});

test("the video-lane fixture's viewport draws its picture", async ({ k7 }) => {
  const page = await openProject(k7, FIXTURES_WORKSPACE, "video-lane.k7");
  const watch = watchPage(page);
  await expect(viewport(page)).toBeVisible();
  await expectPicture(page);
  watch.assertClean();
});

test("live-video's viewport draws the webcam", async ({ k7 }) => {
  test.skip(k7.target === "ios", "the simulator has no camera");
  const page = await openProject(k7, WORKSPACE, "live-video.k7");
  await expect(viewport(page)).toBeVisible();
  await expectPicture(page);
});

test("a mastering control writes its node file", async ({ k7 }) => {
  const files = await workspace(k7);
  await copyFixture(files, "mastering.k7", WORKSPACE);
  const node = "mastering.k7/nodes/master.k7x";
  const before = await files.readText(WORKSPACE, node);
  const page = await openProject(k7, WORKSPACE, "mastering.k7");
  const watch = watchPage(page);
  await openPanel(page, "Mixer");
  const width = page.getByRole("slider", { name: /^Width/ });
  await expect(width).toHaveValue("100");
  await width.focus();
  // Each key is a gesture the strip writes on key-up; paced, since a key landing before the engine echoes the last is lost.
  for (let v = 101; v <= 105; v++) {
    await page.keyboard.press("ArrowRight");
    await expect(width).toHaveValue(String(v));
  }
  await expect
    .poll(() => files.readText(WORKSPACE, node), { timeout: 10_000 })
    .toMatch(/Width"?\s*:\s*105\b/);
  expect(before).not.toMatch(/Width/);
  watch.assertClean();
});
