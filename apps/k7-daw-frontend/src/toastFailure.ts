// toastFailure.ts — a rejection said as an error toast, for a read somebody asked for by clicking:
// swallowed, the click looks like it did nothing.

import { showToast } from "@studio/project-shell/toast";

/** A `.catch` handler saying `say(reason)`. */
export const toastFailure =
  (say: (message: string) => string) =>
  (error: Error): void => {
    showToast({ message: say(error.message), variant: "error" });
  };
