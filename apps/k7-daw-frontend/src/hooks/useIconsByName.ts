// useIconsByName.ts — lucide icons looked up by NAME, from the on-demand chunk, so a name that arrives at run time costs the first screen nothing.
// A reader would get wrong that the lookup is ready at once: it is `null` until the chunk lands, and an unknown name is simply absent.

import type { ComponentType } from "react";
import { useEffect, useState } from "react";

type NamedIcon = ComponentType<{ className?: string }>;
type Icons = Record<string, NamedIcon | undefined>;

let loaded: Icons | null = null;
let pending: Promise<Icons> | null = null;

const load = (): Promise<Icons> => {
  pending ??= import("@studio/ui/icons/all").then((all) => {
    loaded = all as unknown as Icons;
    return loaded;
  });
  return pending;
};

/** Every icon by its PascalCase name, or null while the chunk loads; see `@studio/ui/icons/all` (docs/icons.md). */
export function useIconsByName(): Icons | null {
  const [icons, setIcons] = useState<Icons | null>(loaded);
  useEffect(() => {
    if (loaded) return;
    let live = true;
    void load().then((all) => live && setIcons(all));
    return () => {
      live = false;
    };
  }, []);
  return icons;
}
