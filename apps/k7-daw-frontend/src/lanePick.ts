// lanePick.ts — the lanes picked together, for "Group the N tracks": Shift+click, or the timeline's select mode on touch.

/**
 * The set after `id` is picked or dropped. `anchor` is the lane the caret was on, which the first Shift+click brings in
 * with it; select mode passes null, since only the lanes tapped are meant.
 */
export function togglePicked(
  picked: readonly string[],
  id: string,
  anchor: string | null,
): string[] {
  const base =
    picked.length || !anchor || anchor === id ? [...picked] : [anchor];
  return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
}
