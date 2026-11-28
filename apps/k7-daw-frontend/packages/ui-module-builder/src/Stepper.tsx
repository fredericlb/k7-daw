// Stepper.tsx — the grid editor's −/+ number field for the panel's columns and rows.

import { Minus, Plus } from "@studio/ui/icons";
import { useBuilderLabels } from "./labels";

const BUTTON =
  "grid h-6 w-6 place-items-center rounded border border-hairline hover:bg-row disabled:opacity-40 pointer-coarse:size-11";

export function Stepper({
  label,
  value,
  min,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const t = useBuilderLabels();
  return (
    <div className="flex items-center gap-1 text-xs text-fg-2">
      <span>{label}</span>
      <button
        type="button"
        className={BUTTON}
        aria-label={t.fewer(label)}
        title={t.fewer(label)}
        disabled={disabled || value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus className="h-3 w-3" />
      </button>
      <span className="w-4 text-center font-mono text-fg-1">{value}</span>
      <button
        type="button"
        className={BUTTON}
        aria-label={t.more(label)}
        title={t.more(label)}
        disabled={disabled}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="h-3 w-3" />
      </button>
    </div>
  );
}
