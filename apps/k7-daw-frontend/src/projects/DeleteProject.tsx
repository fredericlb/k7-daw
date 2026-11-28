// DeleteProject.tsx — the confirmation behind the row's ⋮ menu. Naming the project IN the question
// is what makes the confirmation useful: "are you sure?" does not say of what.
// See ../../docs/projects.md.

import { Button } from "@studio/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@studio/ui/dialog";
import { Spinner } from "@studio/ui/spinner";
import { useState } from "react";
import { ErrorNote } from "../components/ErrorNote";
import { m } from "../paraglide/messages.js";

export function DeleteProject({
  open,
  onClose,
  /** The project's path in the workspace — what is deleted, and what the question names. */
  path,
  label,
  onDelete,
}: {
  /** Driven from the row's menu, which is what registers the gesture — see ProjectMenu.tsx. */
  open: boolean;
  onClose: () => void;
  path: string;
  label: string;
  onDelete: (onStep: (s: string) => void) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");

  const submit = () => {
    setBusy(true);
    setError("");
    void onDelete(setStep)
      .then(onClose)
      .catch((e: Error) => setError(e.message))
      .finally(() => {
        setBusy(false);
        setStep("");
      });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{m["project.deleteTitle"]({ label })}</DialogTitle>
          <DialogDescription>{m["project.deleteBody"]()}</DialogDescription>
        </DialogHeader>

        <p className="rounded-xl bg-(--k7-input-fill) px-3 py-2 type-mono-value">
          {path}
        </p>
        {/* Where the contents go, said without overselling it: the recycle bin keeps them, which is not an undo button. */}
        <p className="type-secondary text-fg-2">{m["project.deleteKept"]()}</p>

        {step && (
          <p className="type-secondary text-fg-2">
            <Spinner size="xs" inherit className="mr-1 inline" />
            {step}
          </p>
        )}
        {error && (
          <ErrorNote
            failure={{
              title: m["project.deleteFailed"]({ label }),
              detail: error,
            }}
          />
        )}

        <DialogFooter>
          <Button variant="glass" disabled={busy} onClick={onClose}>
            {m["common.cancel"]()}
          </Button>
          <Button variant="destructive" disabled={busy} onClick={submit}>
            {busy && <Spinner inherit className="mr-1" />}
            {m["project.delete"]()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
