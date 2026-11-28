// NoEngine.tsx — the gate's screen with nothing to open the files with: look again, go to the engine settings, or
// leave for the projects. The two ways out are links, which appNav.ts draws in place.

import { Button } from "@studio/ui/button";
import { m } from "../paraglide/messages.js";
import { ENGINE_SETTINGS_ROUTE } from "../projects/api";

export function NoEngine({
  onRefresh,
  projectsHref,
}: {
  onRefresh: () => void;
  /** The home page's address. */
  projectsHref: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-ground p-6 text-center text-fg-1">
      <p className="max-w-md text-fg-2 text-sm">{m["engines.none"]()}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={onRefresh}>{m["common.refresh"]()}</Button>
        <Button asChild variant="glass">
          <a href={ENGINE_SETTINGS_ROUTE}>{m["engines.openSettings"]()}</a>
        </Button>
        <Button asChild variant="glass">
          <a href={projectsHref}>{m["project.backToProjects"]()}</a>
        </Button>
      </div>
    </div>
  );
}
