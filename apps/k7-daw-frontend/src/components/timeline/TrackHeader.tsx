// TrackHeader.tsx — a sound lane's gutter: the meters, the icon, the name, mute, solo and arm, the
// warnings and the lane's menu. The gutter is the row's handle, so it carries the reorder
// gesture.

import { trackLabel } from "@studio/k7-wasm/track";
import { cn } from "@studio/ui/lib/utils";
import type { TrackToggleKind } from "@studio/ui/track-toggle";
import type { MouseEvent, PointerEvent } from "react";
import type { MenuCtx } from "../../contextMenu";
import type { Eff } from "../../laneMix";
import { m } from "../../paraglide/messages.js";
import type { LaneFamily, Row } from "../../rows";
import { TrackIcon, trackIcon } from "../../trackIcons";
import type { WebAutomationLane, WebTimeline, WebTrack } from "../../types";
import { LaneAlternative } from "./LaneAlternative";
import { LaneChip } from "./LaneChip";
import { LaneMeter } from "./LaneMeter";
import { LaneToggle } from "./LaneToggle";
import { LaneVstFreeze } from "./LaneVstFreeze";
import { LaneWarning } from "./LaneWarning";
import {
  controlLabel,
  GRAB_ROW,
  GUTTER_STICKY,
  LABEL_SELECTED,
} from "./shared";

interface TrackHeaderDeps {
  GUTTER: number;
  alt: { alternatives: string[]; alternative: string } | undefined;
  armed: boolean;
  eff: Eff;
  gutterProps: (row: Row) => {
    onPointerDown: (e: PointerEvent) => void;
    onClick: (e: MouseEvent) => void;
    onDoubleClick: () => void;
  };
  iconAside: boolean;
  inSel: boolean;
  isMobile: boolean;
  labelled: boolean;
  laneNodes:
    | {
        alternatives?:
          | Record<string, { alternatives: string[]; alternative: string }>
          | undefined;
        frozen?: Record<string, "at" | "inside"> | undefined;
        autoFrozen?: Record<string, string> | undefined;
        autoFreezeWaiting?: Record<string, string> | undefined;
        automation?: Record<string, WebAutomationLane[]> | undefined;
      }
    | undefined;
  msa: [TrackToggleKind, boolean][];
  msaLine: boolean;
  onContextMenu: (ctx: MenuCtx, x: number, y: number) => void;
  onNodeMenu:
    | ((
        n: {
          module?: string | undefined;
          alternatives?: string[] | undefined;
          alternative?: string | undefined;
          frozen?: "at" | "inside" | undefined;
        },
        at: { x: number; y: number },
      ) => void)
    | undefined;
  onProblems: (() => void) | undefined;
  onReorder:
    | ((family: LaneFamily, lane: string, target: string) => void)
    | undefined;
  onRow: boolean;
  onTrackToggle:
    | ((id: string, control: "arm" | "highlight" | "mute" | "solo") => void)
    | undefined;
  picked: string[];
  row: { kind: "track"; track: WebTrack; index: number; grouped: boolean };
  shownTimeline: WebTimeline | null;
  t: WebTrack;
  ti: number;
  trackWarnings: Record<string, string[]> | undefined;
  twoLine: boolean;
}

export function TrackHeader(d: TrackHeaderDeps) {
  const {
    GUTTER,
    alt,
    armed,
    eff,
    gutterProps,
    iconAside,
    inSel,
    isMobile,
    labelled,
    laneNodes,
    msa,
    msaLine,
    onContextMenu,
    onNodeMenu,
    onProblems,
    onReorder,
    onRow,
    onTrackToggle,
    picked,
    row,
    shownTimeline,
    t,
    ti,
    trackWarnings,
    twoLine,
  } = d;
  return (
    <>
      {/* The gutter: the name, its icon and M S A, and the handle that reorders the lane. */}
      <div
        style={{ width: GUTTER }}
        {...gutterProps(row)}
        // Right-click the gutter → the track's own commands; a position in its lane has a menu of its own (TrackLane).
        onContextMenu={(e) => {
          e.preventDefault();
          onContextMenu?.(
            {
              kind: "track",
              id: t.id,
              ...(picked.length > 1 && picked.includes(t.id) ? { picked } : {}),
            },
            e.clientX,
            e.clientY,
          );
        }}
        className={cn(
          // No `relative`: GUTTER_STICKY positions it, and two position classes would fight in `cn`.
          "flex shrink-0 cursor-pointer select-none overflow-hidden border-r border-hairline",
          msaLine
            ? "flex-col justify-center gap-2 px-1"
            : twoLine
              ? "items-center gap-1.5 px-2"
              : "items-center gap-1 px-2",
          GUTTER_STICKY,
          onReorder && !t.generated && GRAB_ROW,
          // On the row: a faint tint. Label selected: the full caret mark.
          onRow && !labelled && "bg-primary/10",
          inSel && "bg-primary/20",
          (labelled || picked.includes(t.id)) && LABEL_SELECTED,
        )}
      >
        {/* Both live meters, subscribing for themselves — see LaneMeter. */}
        {/* None on a timeline's lane: the engine plays none, only the song lane it is placed on. */}
        {!shownTimeline && <LaneMeter index={ti} armed={armed} />}
        {/* On a desk the icon stands beside both lines, the name's and the M S A's, two lines tall. */}
        {iconAside && (
          <TrackIcon
            name={t.name}
            color={t.color || undefined}
            className={cn(
              "relative shrink-0 text-[28px]",
              !t.color && "opacity-70",
              row.grouped && "ml-3",
            )}
          />
        )}
        <div
          className={
            iconAside
              ? "flex min-w-0 flex-1 flex-col justify-center gap-px"
              : "contents"
          }
        >
          {/* The instrument the name's prefix asks for ("ge.lead" → a strat), in the track's colour; undeclared gets a question mark. */}
          <span
            // The row shows the label alone, so the full name — the track's id and filename — has to be reachable here.
            title={[
              t.name,
              trackIcon(t.name)?.label,
              armed && "record-armed; records on play",
            ]
              .filter(Boolean)
              .join(" — ")}
            className={cn(
              "relative flex min-w-0 items-center gap-1 truncate",
              twoLine ? "flex-none" : "flex-1",
              row.grouped && !iconAside && "pl-3",
              // Armed red, soloed yellow. A ternary, not two classes: both can be true, and armed is about to write to disk.
              armed ? "text-arm" : eff.solo && "text-solo",
            )}
          >
            {!iconAside && (
              <TrackIcon
                name={t.name}
                color={t.color || undefined}
                // A coloured icon is the track's identity and holds full strength; an uncoloured one is decoration and sits back.
                className={cn("shrink-0", !t.color && "opacity-70")}
              />
            )}
            {/* Which attribute set this lane plays, before the name; `shrink-0` means a narrow gutter eats the name, not this. */}
            {alt && onNodeMenu && !shownTimeline && (
              <LaneAlternative
                track={t.name}
                names={alt.alternatives}
                current={alt.alternative}
                onOpen={(at) =>
                  onNodeMenu(
                    {
                      // A lane IS a module node, so it is addressable as one (apps/k7-daw-wasm/song/docs/trackModules.md).
                      module: t.id,
                      alternatives: alt.alternatives,
                      alternative: alt.alternative,
                      frozen: laneNodes?.frozen?.[t.id],
                    },
                    at,
                  )
                }
              />
            )}
            {/* The label alone: the row's position and the icon already say what "3.ge." would repeat at the gutter's expense. */}
            <span className="truncate">{trackLabel(t.name)}</span>
            {trackWarnings?.[t.id] && (
              <LaneWarning
                sentences={trackWarnings[t.id]}
                onOpen={onProblems}
              />
            )}
            <LaneVstFreeze
              rendered={laneNodes?.autoFrozen?.[t.id]}
              waiting={laneNodes?.autoFreezeWaiting?.[t.id]}
            />
          </span>
          {/* [m]ute / [s]olo / [a]rm, the graph's track nodes' own controls; a collapsed phone row keeps the name, mute and solo staying in the lane menu. */}
          {onTrackToggle && !shownTimeline && (msaLine || !isMobile) && (
            <div
              className={cn(
                "relative flex items-center",
                msaLine
                  ? "w-full gap-0.5"
                  : twoLine
                    ? "shrink-0 gap-0.5"
                    : "shrink-0 gap-1",
              )}
            >
              {msa.map(([control, on]) => (
                <LaneToggle
                  key={control}
                  kind={control}
                  on={on}
                  title={controlLabel(control, t.name)}
                  ariaLabel={controlLabel(control, t.name)}
                  touch={msaLine}
                  onToggle={() => onTrackToggle(t.id, control)}
                />
              ))}
            </div>
          )}
        </div>
        {onTrackToggle && !shownTimeline && isMobile && !msaLine && (
          <LaneChip
            mute={msa[0][1]}
            solo={msa[1][1]}
            arm={msa[2][1]}
            title={m["tl.laneChip"]({ name: t.name })}
            onOpen={(cx, cy) =>
              onContextMenu?.({ kind: "track", id: t.id }, cx, cy)
            }
          />
        )}
      </div>
    </>
  );
}
