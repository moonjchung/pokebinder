import type { Quote, RawVariant, Variant } from './types';
import { isFirstEdition, oddity, toVariants } from './variants';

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

export function parseLiveCard(raw: any): LiveCard {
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
  const tp = id(raw?.thirdParty?.tcgplayer) ?? null;
  const cm = id(raw?.thirdParty?.cardmarket) ?? null;
  if (tp && raw?.pricing?.tcgplayer) tcg[tp] = raw.pricing.tcgplayer;
  if (cm && raw?.pricing?.cardmarket) mkt[cm] = raw.pricing.cardmarket;
  return { id: String(raw?.id ?? ''), name: String(raw?.name ?? ''), rarity: str(raw?.rarity), variants: toVariants(rawVs), tp, cm, tcg, mkt, rootTcg: raw?.pricing?.tcgplayer ?? null, rootMkt: raw?.pricing?.cardmarket ?? null };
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
    const pick = (x: Variant) => tcgKeys(x).find((k) => has.includes(k)) ?? null;
    let k = pick(v);
    if (k) {
      const rivals = group.filter((x) => x.key !== v.key && pick(x) === k);
      if (rivals.some((x) => oddity(x) <= oddity(v))) k = null;
      // A generic card-level price never describes a special foil, stamp or size
      if (k && tp === 0 && oddity(v) > 0) k = null;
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

export const STALE_DAYS = 7;
export const isStale = (iso: string | null, now = Date.now()) => !!iso && now - Date.parse(iso) > STALE_DAYS * 86_400_000;
