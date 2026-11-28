import { cn } from "./lib/utils";

// The raw text under a failure's headline: folded until asked for, since it is written for a bug report.
export function ErrorDetails({
  label,
  detail,
  className,
}: {
  /** The fold's name in the host's language ("Details"). */
  label: string;
  detail: string;
  className?: string;
}) {
  return (
    <details className={cn("text-fg-2 text-xs", className)}>
      <summary className="cursor-pointer select-none py-1 pointer-coarse:py-3.5">
        {label}
      </summary>
      <div className="break-words font-mono">{detail}</div>
    </details>
  );
}
