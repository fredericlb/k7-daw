// RadialSector.tsx — one wedge of a ring: a button clipped to its shape, its icon over it, or a blank wedge that takes no press.
// A reader would get wrong how a wedge is hit: the button covers the whole ring square and `clip-path` cuts it, so only the wedge answers.

import { ClipboardPaste, Copy, Terminal, Trash2 } from "@studio/ui/icons";
import { cn } from "@studio/ui/lib/utils";
import { useIconsByName } from "../hooks/useIconsByName";
import type { Entry, RadialIcon } from "../radialEntries";
import { iconAt, wedge } from "./radialGeometry";

const FIXED = {
  prompt: Terminal,
  copy: Copy,
  delete: Trash2,
  paste: ClipboardPaste,
};

function EntryIcon({
  icon,
  className,
}: {
  icon: RadialIcon;
  className?: string;
}) {
  const named = useIconsByName();
  if ("fixed" in icon) {
    const Fixed = FIXED[icon.fixed];
    return <Fixed className={className} />;
  }
  // An unknown name draws no icon, and the hub still names the entry.
  const Named = named?.[icon.name];
  return Named ? <Named className={className} /> : null;
}

export function Sector({
  i,
  ring,
  extent,
  entry,
  lit,
  opened,
  onLight,
  onPick,
}: {
  i: number;
  ring: { from: number; to: number };
  /** Half the square the ring is drawn in. */
  extent: number;
  entry: Entry | null;
  lit: boolean;
  /** A group whose second ring is showing. */
  opened?: boolean;
  onLight: () => void;
  onPick: () => void;
}) {
  const shape = `path('${wedge(i, ring.from, ring.to, extent)}')`;
  const where = iconAt(i, ring);
  // A blank slot keeps its place, drawn faint, and takes no press.
  if (!entry)
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-white/[0.04]"
        style={{ clipPath: shape }}
      />
    );
  return (
    <>
      <button
        type="button"
        role="menuitem"
        aria-label={entry.text}
        aria-disabled={entry.reason ? true : undefined}
        aria-haspopup={entry.children ? "menu" : undefined}
        aria-expanded={entry.children ? !!opened : undefined}
        tabIndex={-1}
        // A mouse lights on hover; a finger only taps, which lights and picks together.
        onPointerEnter={(e) => e.pointerType === "mouse" && onLight()}
        onFocus={onLight}
        onClick={onPick}
        className={cn(
          "pointer-events-auto absolute inset-0 cursor-pointer bg-(--k7-menu)",
          opened && "bg-(--k7-on-fill)",
          lit && (entry.reason ? "bg-(--k7-on-fill)" : "bg-(--k7-accent)"),
          entry.reason && "cursor-default opacity-40",
        )}
        style={{ clipPath: shape }}
      />
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute flex size-6 items-center justify-center",
          lit && !entry.reason
            ? "text-on-accent"
            : entry.danger
              ? "text-error"
              : "text-fg-1",
          entry.reason && "opacity-40",
        )}
        style={{ left: extent + where.x - 12, top: extent + where.y - 12 }}
      >
        <EntryIcon icon={entry.icon} className="size-5" />
      </span>
    </>
  );
}
