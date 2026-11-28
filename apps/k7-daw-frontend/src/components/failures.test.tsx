// A failure is a headline with the raw text folded under it, in a panel, in a toast and in the safe-mode error.

import {
  onToast,
  showToast,
  type ToastItem,
} from "@studio/project-shell/toast";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { safeModeToast } from "../hooks/useEngineLink";
import { PanelError } from "./PanelError";

describe("a panel's failed read", () => {
  it("folds the raw text where a finger can reach it, not in a tooltip", () => {
    const html = renderToStaticMarkup(
      <PanelError what="the history" detail="502 relay" onRetry={() => {}} />,
    );
    expect(html).toContain("Could not read the history");
    expect(html).toMatch(/<details.*502 relay.*<\/details>/s);
    expect(html).not.toContain('title="502 relay"');
  });
});

describe("a failure toast", () => {
  it("carries the raw text apart from its headline", () => {
    const heard: ToastItem[] = [];
    const off = onToast((t) => heard.push(t));
    showToast({
      message: "Could not play kick",
      detail: "404",
      variant: "error",
    });
    off();
    expect(heard[0]).toMatchObject({
      message: "Could not play kick",
      detail: "404",
    });
  });
});

describe("the safe-mode error", () => {
  it("has a button to the engine settings where this page can open them", () => {
    const open = vi.fn();
    const t = safeModeToast("safe mode", open);
    expect(t.action?.label).toBe("Engine settings");
    t.action?.onClick();
    expect(open).toHaveBeenCalled();
    expect(safeModeToast("safe mode").action).toBeUndefined();
  });
});
