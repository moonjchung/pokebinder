import type { Item, Lot } from './types';

const SIGN: Record<string, string> = { USD: '$', EUR: '€', JPY: '¥', GBP: '£', CAD: 'CA$', AUD: 'A$' };
export function money(amount: number | null | undefined, currency: string | null | undefined): string {
  if (amount == null || !Number.isFinite(amount) || !currency) return 'No price';
  const digits = currency === 'JPY' ? 0 : 2;
  const body = Math.abs(amount).toFixed(digits).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${amount < 0 ? '−' : ''}${SIGN[currency] ?? currency + ' '}${body}`;
}
/** True when a played, ungraded card only has the general market price, which is not a price for its condition. */
export const isGeneralPrice = (i: Pick<Item, 'price' | 'priceBasis' | 'condition' | 'grader'>) => i.price !== null && i.priceBasis !== 'manual' && !i.grader && i.condition !== 'NM';
export const signed = (n: number, c: string) => (n > 0 ? '+' : '') + money(n, c);

/** Accepts "12.50", "$1,234.50" and "12,50". Returns undefined when it is not a valid amount. */
export function parseAmount(text: string): number | null | undefined {
  let t = text.trim().replace(/[^\d.,-]/g, '');
  if (!text.trim()) return null;
  if (/,\d{1,2}$/.test(t) && !t.includes('.')) t = t.replace(',', '.');
  t = t.replace(/,/g, '');
  const n = Number(t);
  return t !== '' && Number.isFinite(n) && n >= 0 ? n : undefined;
}

export type CurrencyTotal = {
  currency: string;
  value: number; // everything priced in this currency
  manual: number; // part of value typed in by the user
  assumed: number; // part of value where a general market price stands in for a played card
  cost: number; costValue: number; // cost, and current value, of copies whose cost is known in this currency
};
export type Portfolio = { totals: CurrencyTotal[]; cards: number; unpriced: number; review: number; outdated: number };

/** Totals per currency. Currencies are never added together. */
export function summarize(items: Item[], lots: Lot[]): Portfolio {
  const by = new Map<string, CurrencyTotal>();
  const get = (c: string) => by.get(c) ?? (by.set(c, { currency: c, value: 0, manual: 0, assumed: 0, cost: 0, costValue: 0 }), by.get(c)!);
  const p: Portfolio = { totals: [], cards: 0, unpriced: 0, review: 0, outdated: 0 };
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const i of items) {
    p.cards += i.qty;
    if (i.needsReview) p.review++;
    if (i.price === null || !i.currency) { p.unpriced += i.qty; continue; }
    if (i.priceMissing) p.outdated++;
    const t = get(i.currency);
    t.value += i.price * i.qty;
    if (i.priceBasis === 'manual') t.manual += i.price * i.qty;
    else if (isGeneralPrice(i)) t.assumed += i.price * i.qty;
  }
  for (const l of lots) {
    const i = byId.get(l.itemId);
    if (!i || i.price === null || l.unitCost === null || !l.currency || l.currency !== i.currency) continue;
    const t = get(l.currency);
    t.cost += l.unitCost * l.qty;
    t.costValue += i.price * l.qty;
  }
  p.totals = [...by.values()].sort((a, b) => b.value - a.value);
  return p;
}

export const calcOffer = (value: number, percent: number) => Math.round(value * percent) / 100;
