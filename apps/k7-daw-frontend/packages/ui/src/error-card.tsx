import type * as React from "react";
import { ErrorDetails } from "./error-details";
import { TriangleAlert } from "./icons";
import { cn } from "./lib/utils";

// A failure that stays until fixed: error border and tint, the title, the cause in one line, and the raw text folded.
export function ErrorCard({
  title,
  children,
  detail,
  detailsLabel = "Details",
  className,
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
  /** The raw text of the failure, folded under `detailsLabel`. */
  detail?: string;
  detailsLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-3 rounded-(--k7-r-rows) border border-(--k7-error-line) bg-(--k7-error-fill) px-3.5 py-3",
        className,
      )}
    >
      <TriangleAlert
        className="mt-0.5 size-5 shrink-0 text-error"
        aria-hidden
      />
      <div className="min-w-0">
        <p className="type-label text-fg-1">{title}</p>
        {children ? (
          <p className="type-secondary text-fg-2">{children}</p>
        ) : null}
        {detail ? <ErrorDetails label={detailsLabel} detail={detail} /> : null}
      </div>
    </div>
  );
}
