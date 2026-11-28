// PanelHost.tsx — a right panel in its frame, with its body behind a boundary of its own: a panel
// that throws leaves the frame and its close button, and the editor and the engine link where they are.

import type { ComponentProps } from "react";
import { PaneBoundary } from "../PaneBoundary";
import { PanelFrame } from "./panels";

export function PanelHost({
  resetKey,
  onError,
  children,
  ...frame
}: Pick<
  ComponentProps<typeof PanelFrame>,
  "id" | "phone" | "onClose" | "children"
> &
  Pick<ComponentProps<typeof PaneBoundary>, "resetKey" | "onError">) {
  return (
    <PanelFrame {...frame}>
      {/* Keyed on the panel, so one that threw does not leave its card on the next. */}
      <PaneBoundary
        key={frame.id}
        name={frame.id}
        resetKey={resetKey}
        onError={onError}
      >
        {children}
      </PaneBoundary>
    </PanelFrame>
  );
}
