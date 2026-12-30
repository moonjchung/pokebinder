import type { Condition, Lang } from './types';

/** A card that was looked up, not bought. Kept for a day, so an app that closes by accident loses nothing. */
export type Looked = {
  id: string; lang: Lang; name: string; setName: string; num: string; official: number | null; setId: string; serieId: string | null;
  at: number; variantKey: string | null; variantLabel: string | null; condition: Condition | null; /** What the seller wants, as typed. */ ask: string;
  /** JustTCG's answer, and the price that was showing. */ body: unknown; price: { amount: number; currency: string } | null; general: boolean;
  /** Opened while browsing: its prices are kept for the day too, but it isn't on the list. */ quiet?: boolean;
};
export const KEEP = 24 * 3_600_000;
const MOST = 150;
const same = (a: Pick<Looked, 'id' | 'lang'>, b: Pick<Looked, 'id' | 'lang'>) => a.id === b.id && a.lang === b.lang;
/** Drops what is older than a day. A time in the future means the phone's clock was changed, and counts as old. */
export const fresh = (l: Looked[], now: number) => l.filter((x) => now - x.at < KEEP && x.at <= now + 60_000);
/** Puts a card on top. A card already there keeps what is known about it. */
export const lookAt = (l: Looked[], card: Looked, now: number): Looked[] => { const rest = fresh(l, now); const old = rest.find((x) => same(x, card)); if (card.quiet && old) return rest; return [old?.body ? { ...old, quiet: false } : old ? { ...old, at: card.at, quiet: false } : card, ...rest.filter((x) => x !== old)].slice(0, MOST); };
export const change = (l: Looked[], card: Pick<Looked, 'id' | 'lang'>, p: Partial<Looked>) => l.map((x) => (same(x, card) ? { ...x, ...p } : x));
export const hoursLeft = (x: Looked, now: number) => Math.max(1, Math.ceil((x.at + KEEP - now) / 3_600_000));
export function parseLooked(text: string | null): Looked[] {
  try { const l = JSON.parse(text ?? '[]'); return Array.isArray(l) ? l.filter((x) => x && typeof x.id === 'string' && (x.lang === 'en' || x.lang === 'ja') && typeof x.at === 'number' && typeof x.name === 'string') : []; } catch { return []; }
}
/** How an asking price compares, in whole percent. Never across currencies. */
export function compare(ask: number | null | undefined, price: { amount: number; currency: string } | null): { pct: number; gap: number } | null {
  if (!ask || !price || price.currency !== 'USD' || price.amount <= 0) return null;
  return { pct: Math.round((ask / price.amount) * 100), gap: Math.round((ask - price.amount) * 100) / 100 };
}
