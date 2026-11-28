// PaneBoundary.tsx — what keeps one pane's fault in that pane. Every pane stays mounted, so
// without it a throw in a HIDDEN one unmounts the whole app; with it, the pane draws a card and
// the rest keeps playing. It resets on `resetKey` (a reload brings new data, worth a new try).
// See docs/shell.md, "A fault stays in its pane".

import { PROFILING } from "@studio/project-shell/profiling";
import {
  Component,
  Profiler,
  type ProfilerOnRenderCallback,
  type ReactNode,
} from "react";
import { m } from "./paraglide/messages.js";

/** Per pane, under `?profile=1`: commits and their render time — what a hidden pane costs (docs/shell.md). */
type PaneRenders = Record<string, { commits: number; ms: number }>;
declare global {
  interface Window {
    __k7PaneRenders?: PaneRenders;
  }
}
const countRender: ProfilerOnRenderCallback = (id, _phase, actualMs) => {
  const all = window.__k7PaneRenders ?? {};
  const pane = all[id] ?? { commits: 0, ms: 0 };
  all[id] = { commits: pane.commits + 1, ms: pane.ms + actualMs };
  window.__k7PaneRenders = all;
};

interface Props {
  /** What the card and the log call this pane. */
  name: string;
  /** A change here clears the fault and renders the children again. */
  resetKey?: unknown;
  /** Told once per fault, for the shell's log. */
  onError?: (name: string, error: Error) => void;
  /** For what floats over the page (a bar, an overlay): the card floats too, taking no room. */
  floating?: boolean;
  /** Offered on the card, to put away the thing that threw. */
  onClose?: () => void;
  children: ReactNode;
}

interface State {
  error: Error | null;
  key: unknown;
}

export class PaneBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(
    props: Props,
    state: State,
  ): Partial<State> | null {
    // A new reload key is a new chance: the data that broke the pane may be gone.
    return props.resetKey !== state.key
      ? { key: props.resetKey, error: null }
      : null;
  }

  // The console gets it from createRoot's onCaughtError, with the component stack (appMain.tsx).
  componentDidCatch(error: Error): void {
    this.props.onError?.(this.props.name, error);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error && PROFILING)
      return (
        <Profiler id={this.props.name} onRender={countRender}>
          {this.props.children}
        </Profiler>
      );
    if (!error) return this.props.children;
    const { floating, onClose } = this.props;
    return (
      <div
        className={
          floating
            ? "pointer-events-none fixed inset-x-0 bottom-24 z-(--k7-z-menu) flex justify-center p-4"
            : "flex h-full min-h-0 w-full items-center justify-center p-4"
        }
      >
        <div
          className={`max-w-md rounded border border-error/40 p-3 text-sm ${floating ? "pointer-events-auto bg-panel shadow-2xl" : "bg-error/10"}`}
        >
          <div className="font-medium text-error">
            {m["pane.failed"]({ name: this.props.name })}
          </div>
          {/* The raw message is for a bug report, so it stays folded until asked for. */}
          <details className="mt-1 text-fg-2 text-xs">
            <summary className="cursor-pointer select-none">
              {m["pane.details"]()}
            </summary>
            <div className="mt-1 break-words font-mono">{error.message}</div>
          </details>
          <button
            type="button"
            className="mt-2 rounded border border-hairline px-2 py-0.5 text-xs hover:bg-row"
            onClick={() => this.setState({ error: null })}
          >
            {m["pane.retry"]()}
          </button>
          {onClose && (
            <button
              type="button"
              className="mt-2 ml-2 rounded border border-hairline px-2 py-0.5 text-xs hover:bg-row"
              onClick={onClose}
            >
              {m["common.close"]()}
            </button>
          )}
        </div>
      </div>
    );
  }
}
