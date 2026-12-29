/** Which card a swipe lands on: at most one step, and only for a real push. `dx` is how far the row was dragged, right being positive. */
export function landing(index: number, count: number, dx: number, vx: number, width: number): number {
  'worklet';
  const flick = Math.abs(vx) > 450 && Math.abs(dx) > 12;
  // A flick back the other way is a change of mind, so it stays
  const step = flick ? (vx < 0 && dx < 0 ? 1 : vx > 0 && dx > 0 ? -1 : 0) : dx < -width * 0.3 ? 1 : dx > width * 0.3 ? -1 : 0;
  return Math.min(count - 1, Math.max(0, index + step));
}

/** The order to swipe in after cards were removed, or after one was combined with another copy. The place being looked at is kept. */
export function reorder(ids: number[], index: number, alive: Set<number>, became?: number): { ids: number[]; index: number } | null {
  const now = became ?? ids[index]; if (!alive.has(now)) return null;
  const next = ids.map((id, n) => (n === index ? now : id)).filter((id, n) => n === index || (id !== now && alive.has(id)));
  return { ids: next, index: next.indexOf(now) };
}

/** Where to scroll so a row shows in the middle, or null when all of it is already on screen. */
export function scrollFor(row: number, size: { head: number; row: number }, view: { y: number; height: number }): number | null {
  const top = size.head + row * size.row;
  if (top >= view.y && top + size.row <= view.y + view.height) return null;
  return Math.max(0, top - (view.height - size.row) / 2);
}
