import type { Quote, RawVariant, Variant } from './types';
import { asSold, isFirstEdition, oddity, ordinaryListing, toVariants, variantKey } from './variants';

const pos = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const id = (v: unknown): number | undefined => (typeof v === 'number' && v > 0 ? v : undefined);

/** A TCGdex card response reduced to what pricing needs. */
export type LiveCard = {
  id: string; name: string; rarity: string | null; variants: Variant[]; tp: number | null; cm: number | null;
  tcg: Record<string, any>; // TCGplayer prices by product ID
  mkt: Record<string, any>; // Cardmarket prices by product ID
  rootTcg: any; rootMkt: any;
};

const PRICED_AS: Record<string, RawVariant> = {
  normal: { t: 'normal' }, unlimited: { t: 'normal' }, 'unlimited-normal': { t: 'normal' }, holofoil: { t: 'holo' }, 'unlimited-holofoil': { t: 'holo' }, 'reverse-holofoil': { t: 'reverse' },
  '1st-edition': { t: 'normal', st: ['1st-edition'] }, '1st-edition-normal': { t: 'normal', st: ['1st-edition'] }, '1st-edition-holofoil': { t: 'holo', st: ['1st-edition'] },
};
/** One day's TCGplayer market prices in cents, by product and then by TCGplayer's name for the printing. */
export type Daily = { at: string; of: Map<number, Record<string, number>> };
const setOf = (cardId: unknown) => String(cardId ?? '').replace(/-[^-]*$/, '');
/** Both come from TCGplayer, so the newer one wins. A printing that only one of them has a price for keeps it. */
function withDaily(old: any, cents: Record<string, number>, at: string) {
  const older = !!old?.updated && Date.parse(old.updated) > Date.parse(at); const out: any = { ...(old ?? {}), updated: older ? old.updated : at };
  for (const [name, c] of Object.entries(cents)) { const k = name.toLowerCase().replace(/ /g, '-'); if (!older || !(pos(old[k]?.marketPrice) !== null)) out[k] = { ...(old?.[k] ?? {}), marketPrice: c / 100 }; }
  return out;
}
/** Printings that TCGplayer lists with a real price. A price is proof that the printing exists. */
const pricedNames = (p: any) => Object.keys(p ?? {}).filter((k) => PRICED_AS[k] && p[k] && [p[k].lowPrice, p[k].midPrice, p[k].highPrice, p[k].marketPrice].some((x) => pos(x) !== null));

/**
 * `known` is what the built-in catalog lists. TCGdex answers "normal" with the ID "generated" when it has no
 * printing data for a card, so that answer is ignored. Printings then come from the catalog and from price
 * listings. An empty list means nobody knows, and the user is asked.
 */
export function parseLiveCard(raw: any, known: RawVariant[] = [], daily: Daily | null = null, listing: number | null = null): LiveCard {
  const sold = (v: RawVariant) => asSold(setOf(raw?.id), v);
  const detailed: any[] = Array.isArray(raw?.variants_detailed) ? raw.variants_detailed : [];
  const tcg: Record<string, any> = {};
  const mkt: Record<string, any> = {};
  const rawVs: RawVariant[] = [];
  for (const v of detailed) {
    if (typeof v?.type !== 'string') continue;
    const tp = id(v.thirdParty?.tcgplayer);
    const cm = id(v.thirdParty?.cardmarket);
    rawVs.push({
      t: v.type, sub: str(v.subtype) ?? undefined, size: v.size && v.size !== 'standard' ? String(v.size) : undefined,
      st: Array.isArray(v.stamp) && v.stamp.length ? v.stamp.map(String) : undefined, f: str(v.foil) ?? undefined, tp, cm,
    });
    if (tp && v.pricing?.tcgplayer) tcg[tp] = v.pricing.tcgplayer;
    if (cm && v.pricing?.cardmarket) mkt[cm] = v.pricing.cardmarket;
  }
  const cm = id(raw?.thirdParty?.cardmarket) ?? null;
  // TCGdex can leave a listing number out that the catalog has
  if (rawVs.some((v) => !v.tp)) { const had = toVariants(known); for (const v of rawVs) v.tp ??= had.find((k) => k.key === variantKey(v))?.tp; }
  const tp = id(raw?.thirdParty?.tcgplayer) ?? listing ?? (rawVs.some((v) => v.tp) ? null : ordinaryListing(known));
  if (tp && raw?.pricing?.tcgplayer) tcg[tp] = raw.pricing.tcgplayer;
  if (daily) for (const n of new Set([tp, ...rawVs.map((v) => v.tp), ...known.map((v) => v.tp)])) if (n && daily.of.has(n)) tcg[n] = withDaily(tcg[n], daily.of.get(n)!, daily.at);
  if (cm && raw?.pricing?.cardmarket) mkt[cm] = raw.pricing.cardmarket;
  const placeholder = detailed.length > 0 && detailed.every((v) => v?.variantId === 'generated');
  const rootTcg = (tp && tcg[tp]) || (raw?.pricing?.tcgplayer ?? null);
  const list: RawVariant[] = placeholder || !rawVs.length ? known.map((v) => ({ ...v })) : [...rawVs];
  if (placeholder || !rawVs.length) {
    const own = known.some((v) => v.tp);
    if (!own) for (const k of pricedNames(rootTcg)) if (!known.some((v) => oddity(sold(v)) === 0 && tcgKeys(sold(v)).includes(k))) list.push(PRICED_AS[k]);
  }
  // A logo-stamped reverse holo is sold on the ordinary card's page
  for (const v of list) if (!v.tp && sold(v) !== v) v.tp = list.find((x) => x.tp && oddity(sold(x)) === 0)?.tp;
  // A list can also be incomplete: add a printing that is priced under the ordinary card's own product
  for (const tp1 of new Set(list.filter((v) => v.tp && oddity(v) === 0).map((v) => v.tp!))) {
    const group = list.filter((v) => v.tp === tp1);
    const names = pricedNames(tcg[tp1]);
    const claimed = (k: string) => group.some((v) => tcgKeys(sold(v)).includes(k));
    if (names.some(claimed)) for (const k of names) if (!claimed(k)) list.push({ ...PRICED_AS[k], tp: tp1, cm: group.find((v) => oddity(v) === 0)?.cm });
  }
  rawVs.length = 0; rawVs.push(...list);
  return { id: String(raw?.id ?? ''), name: String(raw?.name ?? ''), rarity: str(raw?.rarity), variants: toVariants(rawVs), tp, cm, tcg, mkt, rootTcg, rootMkt: raw?.pricing?.cardmarket ?? null };
}

/** TCGplayer names each printing inside a product. These are the names that can mean this printing. */
function tcgKeys(v: RawVariant): string[] {
  const first = isFirstEdition(v);
  if (v.t === 'reverse') return first ? [] : ['reverse-holofoil'];
  if (v.t === 'normal') return first ? ['1st-edition', '1st-edition-normal'] : ['normal', 'unlimited', 'unlimited-normal'];
  if (v.t === 'holo') return first ? ['1st-edition-holofoil'] : ['holofoil', 'unlimited-holofoil'];
  return [];
}
const pricedKeys = (p: any) => Object.keys(p ?? {}).filter((k) => p[k] && typeof p[k] === 'object' && pos(p[k].marketPrice) !== null);

/**
 * Market price of one exact printing, or nothing.
 * Two printings can share a product, so a price is only used when it can belong to this printing alone.
 */
export function quotesFor(key: string, live: LiveCard): Quote[] {
  const list = live.variants;
  const v = list.find((x) => x.key === key);
  if (!v) return [];
  const sold = (x: Variant) => asSold(setOf(live.id), x); const odd = (x: Variant) => oddity(sold(x));
  // One set lists its stamped reverse holo a second time without the stamp. That is the same card, not a rival
  const twin = (x: Variant) => (sold(x) !== x || sold(v) !== v) && sold(x).t === 'reverse' && sold(v).t === 'reverse' && !odd(x) && !odd(v);
  const anyOwnTcg = list.some((x) => x.tp);
  const anyOwnMkt = list.some((x) => x.cm);
  const tpOf = (x: Variant) => x.tp ?? (anyOwnTcg ? null : live.tp ?? 0);
  const cmOf = (x: Variant) => x.cm ?? (anyOwnMkt ? null : live.cm ?? 0);
  const out: Quote[] = [];

  const tp = tpOf(v);
  const tcg = tp === null ? null : tp === 0 ? live.rootTcg : live.tcg[tp];
  if (tcg) {
    const group = list.filter((x) => tpOf(x) === tp);
    const has = pricedKeys(tcg);
    const pick = (x: Variant) => tcgKeys(sold(x)).find((k) => has.includes(k)) ?? null;
    let k = pick(v);
    if (k) {
      const rivals = group.filter((x) => x.key !== v.key && !twin(x) && pick(x) === k);
      if (rivals.some((x) => odd(x) <= odd(v))) k = null;
      // A generic card-level price never describes a special foil, stamp or size
      if (k && tp === 0 && odd(v) > 0) k = null;
    } else if (group.length === 1 && has.length === 1 && tp !== 0) k = has[0];
    if (k) out.push({ source: 'tcgplayer', amount: tcg[k].marketPrice, currency: 'USD', low: pos(tcg[k].lowPrice), updated: str(tcg.updated) });
  }

  const cm = cmOf(v);
  const mkt = cm === null ? null : cm === 0 ? live.rootMkt : live.mkt[cm];
  if (mkt) {
    const group = list.filter((x) => cmOf(x) === cm);
    // On Cardmarket the "-holo" columns are the reverse holo; the plain columns are the ordinary card
    const usesReverse = (x: Variant) => x.t === 'reverse' && group.some((y) => y.t !== 'reverse');
    const col = usesReverse(v) ? 'trend-holo' : 'trend';
    const rivals = group.filter((x) => x.key !== v.key && usesReverse(x) === usesReverse(v) && oddity(x) <= oddity(v));
    const amount = pos(mkt[col]);
    if (amount !== null && rivals.length === 0 && !(cm === 0 && oddity(v) > 0))
      out.push({ source: 'cardmarket', amount, currency: 'EUR', low: pos(mkt[usesReverse(v) ? 'low-holo' : 'low']), updated: str(mkt.updated) });
  }
  return out;
}

export function bestQuote(quotes: Quote[], prefer: 'tcgplayer' | 'cardmarket'): Quote | null {
  return quotes.find((q) => q.source === prefer) ?? quotes[0] ?? null;
}

export type Cheapest = { amount: number; currency: string; from: boolean };
/** The lowest market price among a card's printings, in one currency. `from` says that other printings can cost more. */
export function cheapest(live: LiveCard, prefer: 'tcgplayer' | 'cardmarket'): Cheapest | null {
  const all = live.variants.flatMap((v) => quotesFor(v.key, live)); const own = all.filter((q) => q.source === prefer); const list = own.length ? own : all.filter((q) => q.source === all[0].source);
  if (!list.length) return null; const low = list.reduce((a, b) => (b.amount < a.amount ? b : a));
  return { amount: low.amount, currency: low.currency, from: live.variants.length > 1 };
}

export const STALE_DAYS = 7;
export const isStale = (iso: string | null, now = Date.now()) => !!iso && now - Date.parse(iso) > STALE_DAYS * 86_400_000;
