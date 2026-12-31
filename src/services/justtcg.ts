import { CONDITION_NAMES, type CatalogCard, type Condition } from '../core/types';
import { oneMatch, searchName, setSlug } from '../core/justname';
import { asSold, GENERIC_VARIANTS, isFirstEdition, oddity } from '../core/variants';
import { productFor } from './tcgdex';

/** Prices by condition from JustTCG, looked up one card at a time with the user's own key. The app works fully without one. */
const BASE = 'https://api.justtcg.com/v1';
export type Left = { day: number; month: number };
export type Found =
  | { ok: true; amount: number; updated: string | null; left: Left | null }
  | { ok: false; why: 'none' | 'unclear' | 'old'; last: number | null; left: Left | null };
export class JustError extends Error { constructor(readonly kind: 'key' | 'limit' | 'offline' | 'other', message: string) { super(message); } }

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const left = (b: any): Left | null => { const m = b?._metadata; const d = num(m?.apiDailyRequestsRemaining), n = num(m?.apiRequestsRemaining); return d === null || n === null ? null : { day: d, month: n }; };

async function ask(key: string, path: string, fetcher: typeof fetch, items?: object[]): Promise<any> {
  let res: Response; const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15_000);
  try { res = await fetcher(BASE + path, { headers: { Accept: 'application/json', 'x-api-key': key, ...(items ? { 'Content-Type': 'application/json' } : {}) }, ...(items ? { method: 'POST', body: JSON.stringify(items) } : {}), signal: ctl.signal }); }
  catch { throw new JustError('offline', 'Could not reach JustTCG. Check your connection.'); }
  finally { clearTimeout(t); }
  const body = await res.json().catch(() => null);
  if (res.ok) return body;
  if (res.status === 401 || res.status === 403) throw new JustError('key', 'JustTCG did not accept this key. Copy it again from your JustTCG dashboard.');
  if (res.status === 429) throw new JustError('limit', /minute|rate/i.test(`${body?.code} ${body?.error}`) && !/daily|month/i.test(`${body?.code} ${body?.error}`) ? 'Too many lookups in a minute. Wait a moment and try again.' : 'You have used up your JustTCG lookups for now. They come back tomorrow or next month.');
  throw new JustError('other', 'JustTCG had a problem. Try again later.');
}

/** A pasted key often brings spaces or line breaks along. Returns null when it can't be a key. */
export const cleanKey = (s: string): string | null => { const k = s.replace(/\s+/g, ''); return /^[\x21-\x7e]{10,200}$/.test(k) ? k : null; };
/** Throws when the key doesn't work. */
export const testKey = async (key: string, fetcher: typeof fetch = (...a) => fetch(...a)) => left(await ask(key, '/games', fetcher));

type Printing = { t: string; st?: string[] };
/** The names JustTCG, like TCGplayer, can give to an ordinary printing. */
const names = (v: Printing): string[] => {
  const first = isFirstEdition(v);
  if (v.t === 'normal') return first ? ['1st edition', '1st edition normal'] : ['normal', 'unlimited', 'unlimited normal'];
  if (v.t === 'holo') return first ? ['1st edition holofoil'] : ['holofoil', 'unlimited holofoil'];
  return v.t === 'reverse' && !first ? ['reverse holofoil'] : [];
};

/**
 * Picks the price for exactly one printing and condition out of a JustTCG answer.
 * Anything that could belong to more than one printing is reported as unclear, never guessed.
 */
export function pick(body: any, card: Pick<CatalogCard, 'variants' | 'tp' | 'lang'> & { setId?: string }, variantKey: string, condition: Condition): Found {
  if (!productsOf(card).length && body?.found) card = { ...card, tp: Number(body.found) };
  const l = left(body); const no = (why: 'none' | 'unclear' | 'old', last: number | null = null): Found => ({ ok: false, why, last, left: l });
  const tp = productFor(card, variantKey); const listed = card.variants.find((v) => v.key === variantKey) ?? GENERIC_VARIANTS.find((v) => v.key === variantKey);
  if (!tp || !listed) return no('none');
  const own = asSold(card.setId, listed);
  const cards = (Array.isArray(body?.data) ? body.data : []).filter((c: any) => String(c?.tcgplayerId ?? tp) === String(tp));
  if (cards.length !== 1) return no(cards.length ? 'unclear' : 'none');
  // Japanese cards have their own product, so only English ones need their language checked
  const all = (Array.isArray(cards[0].variants) ? cards[0].variants : []).filter((v: any) => v?.condition === CONDITION_NAMES[condition] && (card.lang !== 'en' || !v.language || v.language === 'English'));
  const called = (v: any) => String(v.printing ?? '').replace(/ - .*$/, '').trim().toLowerCase();
  // One set lists its logo-stamped reverse holo twice, once without the stamp. That is the same card, not a rival
  const twin = (v: Printing) => v.t === own.t && own.t === 'reverse' && !oddity(own) && !oddity(v);
  const others = card.variants.filter((v) => v.key !== variantKey && productFor(card, v.key) === tp).map((v) => asSold(card.setId, v)).filter((v) => !twin(v));
  let fit: any[];
  if (oddity(own) === 0) {
    const mine = names(own); if (others.some((o) => names(o).some((n) => mine.includes(n)))) return no('unclear');
    fit = all.filter((v: any) => mine.includes(called(v)));
  } else { if (others.length) return no('unclear'); fit = all; }
  if (!fit.length) return no('none');
  if (new Set(fit.map(called)).size > 1 || fit.length > 1) return no('unclear');
  const v = fit[0]; const price = num(v.price);
  if (price === null || price <= 0) return no(v.priceStatus === 'expired' ? 'old' : 'none', num(v.lastKnownPrice));
  const at = num(v.lastUpdated);
  return { ok: true, amount: price, updated: at ? new Date(at * 1000).toISOString() : null, left: l };
}

export async function conditionPrice(key: string, card: CatalogCard, variantKey: string, condition: Condition, fetcher: typeof fetch = (...a) => fetch(...a)): Promise<Found> {
  const tp = productFor(card, variantKey);
  if (!tp) {
    if (productsOf(card).length || !productFor({ ...card, tp: 1 }, variantKey) || !searchName(card)) return { ok: false, why: 'none', last: null, left: null };
    const a = await searchPrices(key, card, fetcher); return { ...pick(a.body, card, variantKey, condition), left: a.left };
  }
  // Prices that ran out are asked for too, to be able to say so
  const q = { tcgplayerId: String(tp), condition: CONDITION_NAMES[condition], include_price_history: 'false', include_null_prices: 'true' };
  return pick(await ask(key, `/cards?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`, fetcher), card, variantKey, condition);
}

/** The TCGplayer products a card's printings are sold under. Special foils and stamps have one of their own. */
export const productsOf = (card: Pick<CatalogCard, 'variants' | 'tp'> & { setId?: string }): number[] => [...new Set((card.variants.length ? card.variants.map((v) => productFor(card, v.key)) : [card.tp]).filter((n): n is number => !!n))].slice(0, 20);
/** What `pick` needs from an answer, and nothing else, since a day's worth is kept on the phone. */
const slim = (b: any) => ({ data: (Array.isArray(b?.data) ? b.data : []).map((c: any) => ({ tcgplayerId: c?.tcgplayerId, variants: (Array.isArray(c?.variants) ? c.variants : []).map((v: any) => ({ condition: v?.condition, printing: v?.printing, language: v?.language, price: v?.price, lastUpdated: v?.lastUpdated, priceStatus: v?.priceStatus, lastKnownPrice: v?.lastKnownPrice })) })) });
/** Every condition of every printing in one request, which counts as one lookup. Read a price out of `body` with `pick`. */
export async function allPrices(key: string, products: number[], fetcher: typeof fetch = (...a) => fetch(...a)): Promise<{ body: ReturnType<typeof slim>; left: Left | null }> {
  const b = products.length === 1 ? await ask(key, `/cards?tcgplayerId=${products[0]}&include_price_history=false&include_null_prices=true`, fetcher)
    : await ask(key, '/cards', fetcher, products.map((p) => ({ tcgplayerId: String(p), include_price_history: false })));
  return { body: slim(b), left: left(b) };
}

/** Whether JustTCG can be searched for a card whose listing isn't known. */
export const canSearch = (card: CatalogCard) => !!searchName(card);
/**
 * Finds the listing by name, number and set, for cards the catalog has no TCGplayer number for. Usually one lookup.
 * A second one follows only when the first finds nothing at all, because the set can have another name there.
 * `found` is the listing's number, or null when not exactly one card fits.
 */
export async function searchPrices(key: string, card: CatalogCard, fetcher: typeof fetch = (...a) => fetch(...a)): Promise<{ body: ReturnType<typeof slim> & { found: string | null }; left: Left | null }> {
  const q = searchName(card)!, set = setSlug(card);
  const find = (more: string) => ask(key, `/cards?q=${encodeURIComponent(q)}&game=${card.lang === 'ja' ? 'pokemon-japan' : 'pokemon'}${more}&limit=20&include_price_history=false`, fetcher);
  let b: any = null; let l: Left | null = null;
  if (set) try { b = await find(`&set=${set}`); l = left(b); } catch (e) { if (!(e instanceof JustError) || e.kind !== 'other') throw e; }
  if (!b?.data?.length) { b = await find(''); l = left(b) ?? l; }
  const one = oneMatch(card, Array.isArray(b?.data) ? b.data : []);
  return { body: { ...slim({ data: one ? [one] : [] }), found: one ? String(one.tcgplayerId) : null }, left: l };
}
