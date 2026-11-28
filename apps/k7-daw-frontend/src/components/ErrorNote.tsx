// ErrorNote.tsx — a failed action said in the shell's words: the headline names what did not happen, the service's or
// the browser's own text folds under it. See docs/shell.md, "A fault stays in its pane".

import { ErrorCard } from "@studio/ui/error-card";
import { m } from "../paraglide/messages.js";

export interface Failure {
  /** What did not happen, translated. */
  title: string;
  /** The raw text, when there is any beyond the headline. */
  detail?: string;
}

/** The raw text of anything a promise rejected with. */
export const detailOf = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

export function ErrorNote({
  failure,
  className,
}: {
  failure: Failure;
  className?: string;
}) {
  return (
    <ErrorCard
      title={failure.title}
      detail={failure.detail}
      detailsLabel={m["pane.details"]()}
      className={className}
    />
  );
}
