/** Where each button of the bottom row sits, and when the row tucks away. Kept free of React so it can be tested. */
export type Box = { x: number; w: number; seen: boolean };
export type SlotSize = { id: string; w: number; grow?: boolean; /** Has words with room around them, some of which can be given up. */ soft?: boolean; /** Sits at the right edge when nothing else takes the spare room. */ end?: boolean; icon?: boolean; field?: boolean; /** Text widths of the choices, and which one is picked. */ options?: number[]; value?: number };
export type Spread = { width: number; slots: Record<string, Box>; options: Record<string, Box[]>; field: Record<string, Box> };
const GAP = 8, ICON = 48;

/**
 * Closed: the buttons in a row, with spare room given to those that grow. Open: that button moves to the left edge and its
 * choices (or its search box) fan out beside it, while the others fade where they are. `width` is wider than `room` only when
 * the words can't fit, and then the row scrolls sideways.
 */
export function spread(slots: SlotSize[], room: number, open: string | null): Spread {
  const wide = slots.reduce((n, s) => n + s.w, 0) + GAP * (slots.length - 1), softs = slots.filter((s) => s.soft).length;
  const less = softs ? Math.min(12, Math.max(0, (wide - room) / softs)) : 0; if (less) slots = slots.map((s) => (s.soft ? { ...s, w: s.w - less } : s));
  const need = slots.reduce((n, s) => n + s.w, 0) + GAP * (slots.length - 1), growers = slots.filter((s) => s.grow).length;
  const extra = growers ? Math.max(0, room - need) / growers : 0; let x = 0; let width = room;
  const out: Spread = { width, slots: {}, options: {}, field: {} };
  for (const s of slots) { const w = s.w + (s.grow ? extra : 0); if (s.end && !growers) x = Math.max(x, room - w); out.slots[s.id] = { x, w, seen: !open }; x += w + GAP; }
  if (!open) width = Math.max(room, x - GAP);
  for (const s of slots) {
    const at = out.slots[s.id], me = s.id === open;
    if (me && s.icon) out.slots[s.id] = { x: 0, w: ICON, seen: true };
    if (s.field) out.field[s.id] = me ? { x: ICON + GAP, w: room - ICON - GAP, seen: true } : { x: at.x, w: ICON, seen: false };
    if (!s.options) continue;
    const n = s.options.length, start = s.icon ? ICON + GAP : 0, text = s.options.reduce((a, b) => a + b, 0);
    const tight = room - start - text - GAP * (n - 1) < n * 28, gap = tight ? 5 : GAP;
    const pad = Math.max(8, (room - start - text - gap * (n - 1)) / (2 * n));
    // Without an icon, the button itself is the picked choice, so that one goes first
    const order = s.options.map((_, i) => i); if (!s.icon && s.value !== undefined) order.sort((a, b) => (a === s.value ? -1 : b === s.value ? 1 : a - b));
    const boxes: Box[] = []; let ox = start;
    for (const i of order) { const w = s.options[i] + pad * 2; boxes[i] = me ? { x: ox, w, seen: true } : !s.icon && i === s.value ? { ...at, seen: !open } : { x: at.x, w, seen: false }; ox += w + gap; }
    out.options[s.id] = boxes; if (me) width = Math.max(room, ox - gap);
  }
  out.width = width; return out;
}

export type Tuck = { turn: number; hidden: boolean };
/** Scrolling down hides the row and scrolling up brings it back. `turn` is where the finger last changed direction. */
export function tuck(s: Tuck, at: number, max: number): Tuck {
  const y = Math.min(Math.max(0, at), Math.max(0, max));
  if (max < 120 || y <= 24) return { turn: y, hidden: false };
  if (s.hidden) { const turn = Math.max(s.turn, y); return turn - y > 18 ? { turn: y, hidden: false } : { turn, hidden: true }; }
  const turn = Math.min(s.turn, y); return y - turn > 36 ? { turn: y, hidden: true } : { turn, hidden: false };
}

/** A page sends back what was typed, late and sometimes skipping a few. Only something that was never typed, like a cleared search, is news to the box. */
export function echo(waiting: string[], value: string): { waiting: string[]; outside: boolean } {
  const i = waiting.lastIndexOf(value); return i < 0 ? { waiting: [], outside: true } : { waiting: waiting.slice(i + 1), outside: false };
}
