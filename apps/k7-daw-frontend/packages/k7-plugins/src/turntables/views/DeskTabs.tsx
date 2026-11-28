// DeskTabs.tsx — the desk too narrow for two decks side by side: the crossfader always in sight, and one
// panel at a time under a tab each for deck A, deck B and the mixer. Every panel stays mounted, hidden,
// and reads itself out of sight so its meters and records rest. See ../../../docs/turntables/deskLayout.md.

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@studio/ui/tabs";
import type { ReactNode, RefObject } from "react";
import { m } from "../../paraglide/messages.js";
import { InSightContext, useInSight } from "./inSight";

export type DeskTab = "A" | "B" | "mixer";

export function DeskTabs({
  tab,
  onTab,
  crossfader,
  panels,
  scroll,
}: {
  tab: DeskTab;
  onTab: (tab: DeskTab) => void;
  crossfader: ReactNode;
  panels: Record<DeskTab, ReactNode>;
  /** The scrolling box the panels sit in, which the desk measures. */
  scroll: RefObject<HTMLDivElement | null>;
}) {
  const seen = useInSight();
  const label: Record<DeskTab, string> = {
    A: m["vinyl.deck"]({ side: "A" }),
    B: m["vinyl.deck"]({ side: "B" }),
    mixer: m["desk.mixer"](),
  };
  return (
    <Tabs
      value={tab}
      onValueChange={(v) => onTab(v as DeskTab)}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex shrink-0 flex-col gap-1 px-3 pt-2">
        <TabsList className="h-[50px] [&>span]:h-11">
          {(["A", "B", "mixer"] as const).map((t) => (
            <TabsTrigger
              key={t}
              value={t}
              data-deck={t === "mixer" ? undefined : t.toLowerCase()}
              className="h-11 flex-1 text-neon capitalize data-[state=active]:text-neon data-[state=active]:[text-shadow:0_0_8px_var(--k7-neon)]"
            >
              {label[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        {crossfader}
      </div>
      <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto">
        {(["A", "B", "mixer"] as const).map((t) => (
          <TabsContent
            key={t}
            value={t}
            forceMount
            className={tab === t ? "flex min-h-full px-3 py-2" : "hidden"}
          >
            <InSightContext.Provider value={seen && tab === t}>
              {panels[t]}
            </InSightContext.Provider>
          </TabsContent>
        ))}
      </div>
    </Tabs>
  );
}
