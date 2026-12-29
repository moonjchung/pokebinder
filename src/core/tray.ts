/** Singles: a card counts once, however often the camera sees it. Bulk: seeing it again is another copy. */
export type ScanMode = 'singles' | 'bulk';
type Held = { id: number; card: { id: string; lang: string }; qty: number };
export type Added<T> = { list: T[]; did: 'new' | 'more' | 'repeat'; entry: T };

/** Puts a scanned card on the list. Newest first. A card with several versions on the list counts toward the one scanned first, which stands above the versions added by hand. */
export function addScan<T extends Held>(list: T[], card: T['card'], mode: ScanMode, make: () => T): Added<T> {
  const at = list.findIndex((e) => e.card.id === card.id && e.card.lang === card.lang);
  if (at < 0) { const entry = make(); return { list: [entry, ...list], did: 'new', entry }; }
  if (mode === 'singles') return { list, did: 'repeat', entry: list[at] };
  const entry = { ...list[at], qty: list[at].qty + 1 };
  return { list: list.map((e, i) => (i === at ? entry : e)), did: 'more', entry };
}
/** Takes back one scanned copy. The entry goes when it was the only one. */
export const takeBack = <T extends Held>(list: T[], id: number): T[] => list.flatMap((e) => (e.id !== id ? [e] : e.qty > 1 ? [{ ...e, qty: e.qty - 1 }] : []));
/** Another printing or condition of a card on the list, placed right under it. */
export const addVersion = <T extends Held>(list: T[], id: number, make: (from: T) => T): T[] => list.flatMap((e) => (e.id === id ? [e, make(e)] : [e]));
