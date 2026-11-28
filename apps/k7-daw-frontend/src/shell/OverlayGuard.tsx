// OverlayGuard.tsx — one overlay of the shell behind a boundary of its own: a throw in it draws a
// floating card with a way to put it away, and nothing else of the shell is unmounted.

import type { ComponentProps } from "react";
import { PaneBoundary } from "../PaneBoundary";

export function OverlayGuard(
  props: Omit<ComponentProps<typeof PaneBoundary>, "floating">,
) {
  return <PaneBoundary floating {...props} />;
}
