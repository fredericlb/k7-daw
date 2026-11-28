// lanePick.ts — the lanes picked together, for "Group the N tracks": Shift+click, or the timeline's select mode on touch.

/** The set after `id` is picked or dropped; the first Shift+click brings `anchor` along, select mode passes null. */
export function togglePicked(
  picked: readonly string[],
  id: string,
  anchor: string | null,
): string[] {
  const base =
    picked.length || !anchor || anchor === id ? [...picked] : [anchor];
  return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
}
