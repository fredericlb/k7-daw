// useAiOrganize.ts — the builder's half of "AI organize": ask the author what they want, send
// the module to the HOST (which holds the key and the model), and land the answer in the two
// buffers it replaces — the panel and widgets.js. Nothing is written to disk: like every
// builder edit, it waits for Save. The answer is re-checked here, since a host is not trusted
// to have run the same rules. Or copy the same request for a LOCAL Claude Code session, which
// writes the files itself. Rationale: docs/aiOrganize.md.

import {
  type AiRequest,
  type AiResult,
  bindableNames,
  checkAiResult,
  hasLayout,
} from "@studio/k7-wasm/panel";
import { askChoice, askTextAction } from "@studio/project-shell/ask";
import { useCallback, useRef, useState } from "react";
import { claudeCodePrompt, whereIs } from "./claudeCodePrompt";
import { useBuilderLabels } from "./labels";
import { hasLcd } from "./moduleUi";

/** The dialog's second button: the prompt on the clipboard, for a Claude Code session to write the files. */
const COPY = "claude-code";

type AiOrganizeMode = AiRequest["mode"];
type AiParam = AiRequest["params"][number];

/** What a host passes to offer the button; absent, the button is not drawn. */
export type AiOrganizeCall = (
  req: AiRequest,
  onStatus: (text: string) => void,
) => Promise<AiResult>;

/** Whether the browser compiles the script: Rust reads its brackets, only an engine reads it for real, and nothing in it runs here. */
function compiles(script: string): string | null {
  try {
    new Function(
      `"use strict";\n${script.replace(/^\s*export\s+default\s+/m, "return ")}`,
    );
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export function useAiOrganize({
  call,
  module,
  moduleText,
  params,
  uiText,
  widgetsJs,
  canWriteScript,
  uiPath,
  scriptPath,
  onPanel,
  onScript,
  setStatus,
}: {
  call?: AiOrganizeCall;
  module: string;
  moduleText: string;
  params: readonly AiParam[];
  uiText: string;
  widgetsJs: string;
  /** Whether the host serves a widgets.js at all; without one, a screen would have nothing to draw it. */
  canWriteScript: boolean;
  /** Where the panel and the screens live, workspace-relative — what a copied prompt tells a session to write. */
  uiPath: string | null;
  scriptPath: string | null;
  onPanel: (text: string) => void;
  onScript: (text: string) => void;
  setStatus: (s: string) => void;
}): { run?: () => void; busy: string | null } {
  const [busy, setBusy] = useState<string | null>(null);
  const t = useBuilderLabels();
  // The latest inputs, read when the answer ARRIVES: a minute later, the buffers are these, not the click's.
  const latest = useRef({ onPanel, onScript, setStatus });
  latest.current = { onPanel, onScript, setStatus };

  const run = useCallback(async () => {
    if (!call || busy) return;
    // A panel that lays something out is asked about first: change it, or start again — docs/aiOrganize.md.
    let mode: AiOrganizeMode = "reset";
    if (hasLayout(uiText)) {
      const how = await askChoice({
        title: t.aiOrganize,
        body: t.aiHasPanel,
        choices: [
          { key: "reset", label: t.aiReset },
          { key: "update", label: t.aiUpdate },
        ],
      });
      if (how === null) return;
      mode = how as AiOrganizeMode;
    }
    // Copying needs to know which file a session is to write; before the panel is read, it cannot say.
    const actions = uiPath ? [{ key: COPY, label: t.aiCopy }] : [];
    const asked = await askTextAction(
      mode === "update"
        ? {
            title: t.aiUpdateTitle,
            body: t.aiUpdateBody,
            placeholder: t.aiUpdatePlaceholder,
            confirmLabel: t.aiUpdate,
            actions,
            // An update with nothing to change is a request for nothing.
            validate: (v) => (v.trim() ? "" : t.aiSayWhat),
          }
        : {
            title: t.aiOrganize,
            body: uiText.trim()
              ? t.aiReplaceBody(params.length)
              : t.aiNewBody(params.length),
            placeholder: t.aiNewPlaceholder,
            confirmLabel: t.aiGo,
            actions,
          },
    );
    if (asked == null) return;
    const req: AiRequest = {
      module,
      moduleText,
      params: params.map(({ name, meta, value }) => ({ name, meta, value })),
      uiText,
      widgetsJs,
      mode,
      direction: asked.value,
    };
    if (asked.action === COPY && uiPath) {
      const text = claudeCodePrompt(req, {
        ui: uiPath,
        script: canWriteScript ? scriptPath : null,
      });
      try {
        await navigator.clipboard.writeText(text);
        latest.current.setStatus(t.aiCopied(whereIs(uiPath)));
      } catch (e) {
        // No clipboard outside a secure context, or refused: saying so beats a silent nothing.
        latest.current.setStatus(t.aiCopyFailed((e as Error).message));
      }
      return;
    }
    setBusy(t.aiSending);
    try {
      const res = await call(req, setBusy);
      const { ui, issues } = checkAiResult(
        res,
        bindableNames({ params, moduleText }),
        req,
      );
      const broken = res.widgetsJs.trim() ? compiles(res.widgetsJs) : null;
      if (broken) issues.push(t.aiBadScript(broken));
      if (!ui || issues.length) throw new Error(issues.join("; "));
      const screens = hasLcd(ui);
      if (screens && !canWriteScript) throw new Error(t.aiNoScript);
      latest.current.onPanel(res.uiText);
      // A panel with no screen leaves widgets.js alone: an emptied stub would be saved as an empty file.
      if (screens) latest.current.onScript(res.widgetsJs);
      latest.current.setStatus(res.notes || t.aiDone);
    } catch (e) {
      latest.current.setStatus(t.aiFailed((e as Error).message));
    } finally {
      setBusy(null);
    }
  }, [
    call,
    busy,
    module,
    moduleText,
    params,
    uiText,
    widgetsJs,
    canWriteScript,
    uiPath,
    scriptPath,
    t,
  ]);

  return { run: call ? () => void run() : undefined, busy };
}
