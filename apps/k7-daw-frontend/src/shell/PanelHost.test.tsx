// A right panel's body sits behind its own boundary, and a floating boundary's card can be put away.

import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PaneBoundary } from "../PaneBoundary";
import { OverlayGuard } from "./OverlayGuard";
import { PanelHost } from "./PanelHost";

describe("PanelHost", () => {
  it("puts the body, not the frame, behind a boundary keyed on the panel", () => {
    const body = <span>body</span>;
    const frame = PanelHost({
      id: "settings",
      phone: false,
      onClose: () => {},
      resetKey: 1,
      onError: undefined,
      children: body,
    }) as ReactElement<{ children: ReactElement<{ children: ReactNode }> }>;
    const boundary = frame.props.children;
    expect(isValidElement(boundary) && boundary.type).toBe(PaneBoundary);
    expect(boundary.key).toBe("settings");
    expect(boundary.props.children).toBe(body);
  });
});

describe("a floating boundary's card", () => {
  it("floats over the page and offers to close what threw", () => {
    const element = OverlayGuard({
      name: "command bar",
      onClose: vi.fn(),
      children: null,
    });
    const boundary = new PaneBoundary(element.props);
    Object.assign(boundary.state, {
      ...PaneBoundary.getDerivedStateFromError(new Error("boom")),
    });
    const html = renderToStaticMarkup(<>{boundary.render()}</>);
    expect(html).toContain("command bar failed");
    expect(html).toContain("fixed");
    expect(html).toContain("Close");
  });
});
