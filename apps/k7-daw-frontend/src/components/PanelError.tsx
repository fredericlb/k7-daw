// PanelError.tsx — the line a panel shows when a listing could not be read: a headline and Retry, with the raw
// exception text folded under it, since it is not written for people and a tooltip never reaches a finger.

import { Button } from "@studio/ui/button";
import { ErrorDetails } from "@studio/ui/error-details";
import { m } from "../paraglide/messages.js";

export function PanelError({
  what,
  detail,
  onRetry,
}: {
  /** What could not be read, already translated: "the resources". */
  what: string;
  /** The raw error. */
  detail: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="shrink-0 border-b px-2 py-1.5 text-xs">
      <p className="flex flex-wrap items-center gap-x-2 text-error">
        {m["panel.readFailed"]({ what })}
        <Button type="button" variant="link" size="xs" onClick={onRetry}>
          {m["common.retry"]()}
        </Button>
      </p>
      <ErrorDetails label={m["pane.details"]()} detail={detail} />
    </div>
  );
}
