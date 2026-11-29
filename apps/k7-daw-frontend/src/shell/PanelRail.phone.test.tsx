// PanelRail.phone.test.tsx — a phone's rail is capped under the screen's top: without a ceiling it grows past it
// and Close, Help, Settings and the panels sit where no finger reaches.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PanelRail } from "./PanelRail";

const rail = (bottom?: number) =>
  renderToStaticMarkup(
    <PanelRail
      bottom={bottom}
      panes={[]}
      pane="timeline"
      onPane={() => {}}
      panels={[]}
      settingsPressed={false}
      onSettings={() => {}}
      closeHref="/"
      onHelp={() => {}}
    />,
  );

it("a phone's rail never passes the screen's top", () => {
  expect(rail(60)).toContain("max-height:calc(100% - 76px)");
  // Its buttons keep their size and the rail scrolls, rather than squeezing under a finger's width.
  expect(rail(60)).toContain("*:shrink-0");
});

it("a desk's rail keeps its stylesheet ceiling", () => {
  expect(rail()).not.toContain("style=");
});
