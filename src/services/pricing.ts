import type { CatalogCard, Db, Lang, Quote } from '../core/types';
import { bestQuote, parseLiveCard, quotesFor, type LiveCard } from '../core/prices';
import { applyLive, addSet, getCard } from '../db/catalog';
import { getSetting, listItems, listWishes, recordQuotes, replaceManualWithQuote, setSetting, snapshot } from '../db/binder';
import { dailyDate, dailyFor } from './daily';
import type { Client } from './tcgdex';

export type Prefer = 'tcgplayer' | 'cardmarket';
/** Saved prices are good for 12 hours, but never past midnight, so every day gets its own point in the price history. */
export const freshSince = (now = new Date()) => Math.max(now.getTime() - 12 * 3_600_000, new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime());

export type LiveResult = { live: LiveCard | null; fetchedAt: number | null; state: 'fresh' | 'saved' | 'missing' | 'offline' };

const products = (card: CatalogCard | null, raw?: any) => [card?.tp, ...(card?.variants ?? []).map((v) => v.tp), Number(raw?.thirdParty?.tcgplayer) || null, ...(Array.isArray(raw?.variants_detailed) ? raw.variants_detailed : []).map((v: any) => Number(v?.thirdParty?.tcgplayer) || null)];
/** A card priced from the phone alone, or null when the day's prices don't have it. */
async function dailyLive(catalog: Db, card: CatalogCard): Promise<LiveCard | null> {
  const day = await dailyFor(catalog, products(card)); if (!day) return null;
  const live = parseLiveCard({ id: card.id, name: card.name, rarity: card.rarity }, card.variants, day, card.tp); return live.variants.some((v) => quotesFor(v.key, live).length) ? live : null;
}
/** For a page full of price tags: the day's prices when they have the card, without asking anyone. Otherwise like getLive. */
export async function getTag(user: Db, catalog: Db, client: Client, lang: Lang, cardId: string, prefer: Prefer): Promise<LiveResult> {
  const card = prefer === 'tcgplayer' ? await getCard(catalog, lang, cardId) : null; const live = card && (await dailyLive(catalog, card));
  return live ? { live, fetchedAt: null, state: 'fresh' } : getLive(user, catalog, client, lang, cardId);
}

/** Prices for a card: from the phone if recent, otherwise from TCGdex, falling back to the saved copy when offline. */
export async function getLive(user: Db, catalog: Db, client: Client, lang: Lang, cardId: string, force = false): Promise<LiveResult> {
  const card = await getCard(catalog, lang, cardId); const known = card?.variants ?? [];
  const read = async (raw: any) => parseLiveCard(raw, known, await dailyFor(catalog, products(card, raw)), card?.tp ?? null);
  const saved = await user.getFirstAsync<{ json: string; fetchedAt: number }>('SELECT json, fetchedAt FROM card_cache WHERE cardId=? AND lang=?', [cardId, lang]);
  if (saved && !force && saved.fetchedAt >= freshSince()) return { live: await read(JSON.parse(saved.json)), fetchedAt: saved.fetchedAt, state: 'fresh' };
  let raw: any;
  try { raw = await client.card(lang, cardId); } catch {
    if (saved) return { live: await read(JSON.parse(saved.json)), fetchedAt: saved.fetchedAt, state: 'saved' };
    // Without a connection, the day's prices on the phone still know most cards
    const live = card && (await dailyLive(catalog, card)); return live ? { live, fetchedAt: Date.parse((await dailyDate(catalog))!), state: 'saved' } : { live: null, fetchedAt: null, state: 'offline' };
  }
  if (!raw) return { live: null, fetchedAt: null, state: 'missing' };
  const live = await read(raw);
  const slim = { id: raw.id, name: raw.name, rarity: raw.rarity, thirdParty: raw.thirdParty, pricing: raw.pricing, variants_detailed: raw.variants_detailed };
  const now = Date.now();
  await user.runAsync('INSERT INTO card_cache VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET json=excluded.json, fetchedAt=excluded.fetchedAt', [cardId, lang, JSON.stringify(slim), now]);
  await applyLive(catalog, lang, cardId, live);
  await recordQuotes(user, { cardId, lang }, live.variants.flatMap((v) => quotesFor(v.key, live).map((quote) => ({ variantKey: v.key, quote }))));
  return { live, fetchedAt: now, state: 'fresh' };
}

export type RefreshReport = { updated: number; kept: number; missing: number; failed: number; manual: number; fetched: number; hits: { name: string; price: number; currency: string }[] };

/**
 * Updates market prices. Typed prices are left alone, and a price is never erased because a source had none.
 * A raw card with a typed price is still looked up, so its market price history has no gaps, but its value doesn't change.
 * With `all` off, cards already checked today (and within 12 hours) are skipped, which keeps opening the app quick.
 * Gives up after a run of failures, so being offline doesn't mean trying every card.
 */
export async function refreshAll(user: Db, catalog: Db, client: Client, prefer: Prefer, onProgress?: (done: number, total: number) => void, all = true, onLost?: () => void): Promise<RefreshReport> {
  const items = await listItems(user);
  const wishes = await listWishes(user);
  const r: RefreshReport = { updated: 0, kept: 0, missing: 0, failed: 0, manual: 0, fetched: 0, hits: [] };
  const todo = new Map<string, { lang: Lang; cardId: string }>();
  for (const i of items) { if (i.priceBasis === 'manual') r.manual++; if (!i.grader) todo.set(`${i.lang}:${i.cardId}`, i); }
  for (const w of wishes) todo.set(`${w.lang}:${w.cardId}`, w);
  const pricedWith = await getSetting(user, 'pricedWith');
  // Still set if the last update was cut off, when prices may be on the phone without having reached the binder
  const cutOff = (await getSetting(user, 'updating')) === '1';
  // New daily prices reach every card, also the ones TCGdex was already asked about today. That asks nobody again
  const day = await dailyDate(catalog).catch(() => null); const newDay = !!day && day !== (await getSetting(user, 'pricedDay'));
  if (!all && !cutOff && (pricedWith ?? prefer) === prefer && !newDay) {
    const recent = new Map((await user.getAllAsync<{ k: string; at: number }>("SELECT lang || ':' || cardId AS k, fetchedAt AS at FROM card_cache WHERE fetchedAt >= ?", [freshSince()])).map((c) => [c.k, c.at]));
    // A card also needs a look if it was never priced, or if newer prices were saved while looking at its details
    const behind = new Set(items.filter((i) => !i.grader && i.priceBasis !== 'manual' && (!i.priceCheckedAt || Date.parse(i.priceCheckedAt) < (recent.get(`${i.lang}:${i.cardId}`) ?? 0))).map((i) => `${i.lang}:${i.cardId}`));
    for (const k of [...todo.keys()]) if (recent.has(k) && !behind.has(k)) todo.delete(k);
  }
  if (todo.size) await setSetting(user, 'updating', '1');
  const keys = [...todo.keys()]; const giveUp = all ? 8 : 4; let lost = 0;
  const results = new Map<string, LiveResult>();
  let done = 0; const began = Date.now();
  const worker = async () => {
    for (let k = keys.shift(); k && lost < giveUp; k = keys.shift()) {
      const c = todo.get(k)!;
      const res = await getLive(user, catalog, client, c.lang, c.cardId, all);
      results.set(k, res);
      if (res.state === 'offline' || res.state === 'saved') { lost++; onLost?.(); } else { lost = 0; if (res.state === 'missing' || res.fetchedAt! >= began) r.fetched++; }
      onProgress?.(++done, todo.size);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  // A card TCGdex gave no answer for still gets the day's dollar price, which is on the phone already
  const own = new Map<string, Quote>(); const answered = (k: string) => { const s = results.get(k)?.state; return s === 'fresh' || s === 'missing'; };
  if (day && prefer === 'tcgplayer') for (const i of items) {
    const k = `${i.lang}:${i.cardId}`; if (i.priceBasis === 'manual' || i.grader || !todo.has(k) || answered(k)) continue;
    const card = await getCard(catalog, i.lang, i.cardId); const live = results.get(k)?.live ?? (card && (await dailyLive(catalog, card))); const q = live && quotesFor(i.variantKey, live).find((x) => x.source === 'tcgplayer' && x.updated && Date.parse(x.updated) >= Date.parse(day)); if (q) own.set(`${k}:${i.variantKey}`, q);
  }
  await user.withExclusiveTransactionAsync(async (tx) => {
    for (const i of items) {
      if (i.priceBasis === 'manual' || i.grader || !todo.has(`${i.lang}:${i.cardId}`)) continue;
      const res = results.get(`${i.lang}:${i.cardId}`);
      if (!res || res.state === 'offline' || res.state === 'saved') {
        // Not marked as checked, so TCGdex is asked again next time
        const q = own.get(`${i.lang}:${i.cardId}:${i.variantKey}`); if (!q) { r.failed++; continue; }
        await tx.runAsync(`UPDATE items SET price=?, currency=?, priceBasis='market', priceSource=?, priceUpdatedAt=?, priceMissing=0 WHERE id=? AND variantKey=? AND (priceBasis IS NULL OR priceBasis != 'manual')`, [q.amount, q.currency, q.source, q.updated, i.id, i.variantKey]);
        r.updated++; continue;
      }
      const now = new Date(res.fetchedAt ?? Date.now()).toISOString();
      const q = res.live ? bestQuote(quotesFor(i.variantKey, res.live), prefer) : null;
      if (q) {
        // The user may have typed a price while this was running; that price wins
        await tx.runAsync(`UPDATE items SET price=?, currency=?, priceBasis='market', priceSource=?, priceUpdatedAt=?, priceCheckedAt=?, priceMissing=0 WHERE id=? AND variantKey=? AND (priceBasis IS NULL OR priceBasis != 'manual')`, [q.amount, q.currency, q.source, q.updated, now, i.id, i.variantKey]);
        r.updated++;
      } else {
        await tx.runAsync('UPDATE items SET priceCheckedAt=?, priceMissing=(price IS NOT NULL) WHERE id=? AND (priceBasis IS NULL OR priceBasis != \'manual\')', [now, i.id]);
        if (i.price !== null) r.kept++; else r.missing++;
      }
    }
    for (const w of wishes) {
      const res = results.get(`${w.lang}:${w.cardId}`);
      if (!res?.live) continue;
      const qs = quotesFor(w.variantKey, res.live);
      const q = qs.find((x) => x.currency === w.currency) ?? bestQuote(qs, prefer);
      if (!q) continue;
      await tx.runAsync('UPDATE wishlist SET price=?, priceCurrency=? WHERE cardId=? AND lang=? AND variantKey=?', [q.amount, q.currency, w.cardId, w.lang, w.variantKey]);
      if (w.target !== null && w.currency === q.currency && q.amount <= w.target) r.hits.push({ name: w.name, price: q.amount, currency: q.currency });
    }
  });
  await setSetting(user, 'updating', '');
  // The price graph gets the new prices too
  if (newDay) for (const [k, res] of results) if (res.state === 'fresh' && res.live) { const c = todo.get(k)!; await recordQuotes(user, c, res.live.variants.flatMap((v) => quotesFor(v.key, res.live!).map((quote) => ({ variantKey: v.key, quote })))); }
  if (!r.failed) { await setSetting(user, 'pricedWith', prefer); if (day) await setSetting(user, 'pricedDay', day); }
  await snapshot(user);
  return r;
}

/** Goes back to the market price. The typed price stays unless a market price was actually found. */
export async function returnToMarket(user: Db, catalog: Db, client: Client, item: { id: number; lang: Lang; cardId: string; variantKey: string }, prefer: Prefer): Promise<'done' | 'none' | 'offline'> {
  const res = await getLive(user, catalog, client, item.lang, item.cardId, true);
  if (res.state === 'offline' || res.state === 'saved') return 'offline';
  const q = res.live ? bestQuote(quotesFor(item.variantKey, res.live), prefer) : null;
  if (!q) return 'none';
  await replaceManualWithQuote(user, item.id, q);
  return 'done';
}

export async function checkNewSets(catalog: Db, client: Client, lang: Lang): Promise<{ sets: number; cards: number }> {
  const known = new Map((await catalog.getAllAsync<{ id: string; n: number }>('SELECT id, n FROM sets WHERE lang=?', [lang])).map((s) => [s.id, s.n]));
  const skip = new Set(((await catalog.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key='digital'"))?.value ?? '').split(',').filter(Boolean));
  let sets = 0, cards = 0;
  for (const s of await client.sets(lang)) {
    const total = s?.cardCount?.total ?? 0;
    if (!s?.id || skip.has(s.id) || (known.has(s.id) && known.get(s.id)! >= total)) continue;
    const full = await client.set(lang, s.id);
    if (full?.serie?.id === 'tcgp') { skip.add(s.id); continue; }
    const n = await addSet(catalog, lang, full);
    if (n) { sets++; cards += n; }
  }
  await catalog.runAsync("INSERT INTO meta VALUES ('digital', ?) ON CONFLICT DO UPDATE SET value=excluded.value", [[...skip].join(',')]);
  return { sets, cards };
}

export const quotesForCard = (card: CatalogCard, key: string, live: LiveCard | null): Quote[] => (live ? quotesFor(key, live) : []);
