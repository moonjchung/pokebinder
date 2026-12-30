import type { CatalogCard, Check, CheckKey, CheckSource, Condition, Db, Item, Lot, Quote, SqlValue, Wish } from '../core/types';
import { summarize, type Portfolio } from '../core/money';

const SELECT = `SELECT i.*, COALESCE((SELECT SUM(qty) FROM lots WHERE itemId = i.id), 0) AS qty,
  COALESCE((SELECT SUM(qty) FROM lots WHERE itemId = i.id AND unitCost IS NOT NULL), 0) AS costKnownQty FROM items i`;
const row = (r: any): Item => ({ ...r, needsReview: !!r.needsReview, priceMissing: !!r.priceMissing });

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export const listItems = async (db: Db) => (await db.getAllAsync<any>(`${SELECT} ORDER BY i.id DESC`)).map(row);
export const listLots = (db: Db, itemId?: number) =>
  itemId ? db.getAllAsync<Lot>('SELECT * FROM lots WHERE itemId = ? ORDER BY id DESC', [itemId]) : db.getAllAsync<Lot>('SELECT * FROM lots');
export const getItem = async (db: Db, id: number) => { const r = await db.getFirstAsync<any>(`${SELECT} WHERE i.id = ?`, [id]); return r ? row(r) : null; };

export type NewCopy = {
  card: Pick<CatalogCard, 'id' | 'lang' | 'name' | 'nameEn' | 'setId' | 'setName' | 'num' | 'official' | 'serieId' | 'rarity'>;
  variantKey: string; variantLabel: string; condition: Condition; grader?: string; grade?: string;
  qty: number; unitCost: number | null; costCurrency: string | null; acquiredAt?: string | null; quote?: Quote | null;
  manual?: { amount: number; currency: string; note?: string | null; url?: string | null } | null;
  location?: string | null; notes?: string | null;
};

const checkQty = (q: number) => { if (!Number.isSafeInteger(q) || q < 1) throw new Error('Quantity must be a whole number above zero.'); };

async function addInside(tx: Db, c: NewCopy): Promise<number> {
  checkQty(c.qty);
  const graded = !!c.grader;
  const now = new Date().toISOString();
  const unknown = c.variantKey === 'unknown';
  // Market prices are for raw cards, so a graded card only ever gets a price the user entered
  const q = c.manual || graded ? null : c.quote ?? null;
  const key: SqlValue[] = [c.card.id, c.card.lang, c.variantKey, graded ? 'NM' : c.condition, c.grader ?? '', graded ? c.grade ?? '' : ''];
  const { changes: isNew } = await tx.runAsync(
    `INSERT INTO items (cardId, lang, variantKey, condition, grader, grade, name, nameEn, setId, setName, num, official, serieId, rarity, variantLabel, needsReview, reviewNote, createdAt)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
    [...key, c.card.name, c.card.nameEn, c.card.setId, c.card.setName, c.card.num, c.card.official, c.card.serieId, c.card.rarity, c.variantLabel, unknown ? 1 : 0, unknown ? 'Choose which printing this is.' : null, now]);
  const { id } = (await tx.getFirstAsync<{ id: number }>('SELECT id FROM items WHERE cardId=? AND lang=? AND variantKey=? AND condition=? AND grader=? AND grade=?', key))!;
  await tx.runAsync('INSERT INTO lots (itemId, qty, unitCost, currency, acquiredAt) VALUES (?,?,?,?,?)', [id, c.qty, c.unitCost, c.unitCost === null ? null : c.costCurrency ?? 'USD', c.acquiredAt === undefined ? today() : c.acquiredAt]);
  if (c.location) await tx.runAsync('UPDATE items SET location = ? WHERE id = ?', [c.location, id]);
  if (c.notes) await tx.runAsync('UPDATE items SET notes = ? WHERE id = ?', [c.notes, id]);
  if (c.manual) await writeManual(tx, id, c.manual);
  else if (isNew && await applyCheck(tx, { cardId: c.card.id, lang: c.card.lang, variantKey: c.variantKey, condition: key[3] as Condition, grader: key[4] as string, grade: key[5] as string }, 'market')) return id;
  else if (q) await tx.runAsync(`UPDATE items SET price=?, currency=?, priceBasis='market', priceSource=?, priceUpdatedAt=?, priceCheckedAt=?, priceMissing=0 WHERE id=? AND (priceBasis IS NULL OR priceBasis != 'manual')`, [q.amount, q.currency, q.source, q.updated, now, id]);
  return id;
}

export async function addCopies(db: Db, list: NewCopy[]): Promise<number[]> {
  const ids: number[] = [];
  await db.withExclusiveTransactionAsync(async (tx) => { for (const c of list) ids.push(await addInside(tx, c)); });
  return ids;
}

const writeManual = (tx: Db, id: number, m: { amount: number; currency: string; note?: string | null; url?: string | null }, source = 'manual', at = new Date().toISOString()) =>
  tx.runAsync(`UPDATE items SET price=?, currency=?, priceBasis='manual', priceSource=?, priceUpdatedAt=?, priceCheckedAt=?, priceMissing=0, manualNote=?, manualUrl=? WHERE id=?`, [m.amount, m.currency, source, at, at, m.note ?? null, m.url ?? null, id]);
export const setManualPrice = async (db: Db, id: number, m: { amount: number; currency: string; note?: string | null; url?: string | null }) => { await writeManual(db, id, m); };

/** Swaps a hand-entered price for a market price. Call only once a quote is in hand. */
export const replaceManualWithQuote = (db: Db, id: number, q: Quote) =>
  db.runAsync(`UPDATE items SET price=?, currency=?, priceBasis='market', priceSource=?, priceUpdatedAt=?, priceCheckedAt=?, priceMissing=0, manualNote=NULL, manualUrl=NULL WHERE id=?`, [q.amount, q.currency, q.source, q.updated, new Date().toISOString(), id]);

export async function changeQty(db: Db, id: number, delta: 1 | -1): Promise<'ok' | 'last'> {
  if (delta === 1) {
    const l = await db.getFirstAsync<Lot>('SELECT * FROM lots WHERE itemId=? AND unitCost IS NULL ORDER BY id DESC', [id]);
    if (l) await db.runAsync('UPDATE lots SET qty = qty + 1 WHERE id=?', [l.id]);
    else await db.runAsync('INSERT INTO lots (itemId, qty, acquiredAt) VALUES (?,1,?)', [id, today()]);
    return 'ok';
  }
  const total = (await db.getFirstAsync<{ n: number }>('SELECT COALESCE(SUM(qty),0) n FROM lots WHERE itemId=?', [id]))!.n;
  if (total <= 1) return 'last';
  // Take from copies with no recorded cost first, so purchase records survive
  const l = (await db.getFirstAsync<Lot>('SELECT * FROM lots WHERE itemId=? ORDER BY (unitCost IS NOT NULL), id DESC', [id]))!;
  if (l.qty > 1) await db.runAsync('UPDATE lots SET qty = qty - 1 WHERE id=?', [l.id]);
  else await db.runAsync('DELETE FROM lots WHERE id=?', [l.id]);
  return 'ok';
}

export async function removeItem(db: Db, id: number) {
  await db.withExclusiveTransactionAsync(async (tx) => {
    await tx.runAsync('DELETE FROM lots WHERE itemId=?', [id]);
    await tx.runAsync('DELETE FROM items WHERE id=?', [id]);
  });
}

export async function saveLot(db: Db, itemId: number, l: { id?: number; qty: number; unitCost: number | null; currency: string | null; acquiredAt: string | null }) {
  checkQty(l.qty);
  const c = l.unitCost === null ? null : l.currency ?? 'USD';
  if (l.id) await db.runAsync('UPDATE lots SET qty=?, unitCost=?, currency=?, acquiredAt=? WHERE id=?', [l.qty, l.unitCost, c, l.acquiredAt, l.id]);
  else await db.runAsync('INSERT INTO lots (itemId, qty, unitCost, currency, acquiredAt) VALUES (?,?,?,?,?)', [itemId, l.qty, l.unitCost, c, l.acquiredAt]);
}
/** Deletes one purchase. Returns false, changing nothing, if it holds the last copies. */
export async function deleteLot(db: Db, itemId: number, lotId: number): Promise<boolean> {
  const n = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) n FROM lots WHERE itemId=?', [itemId]))!.n;
  if (n <= 1) return false;
  await db.runAsync('DELETE FROM lots WHERE id=? AND itemId=?', [lotId, itemId]);
  return true;
}

/** Edits an entry. If the change makes it identical to another entry, the two are combined. */
export async function editItem(db: Db, id: number, e: { variantKey: string; variantLabel: string; condition: Condition; grader: string; grade: string; location: string | null; notes: string | null }): Promise<number> {
  let result = id;
  await db.withExclusiveTransactionAsync(async (tx) => {
    const cur = (await tx.getFirstAsync<any>('SELECT * FROM items WHERE id=?', [id]))!;
    const cond = e.grader ? 'NM' : e.condition;
    const grade = e.grader ? e.grade : '';
    const twin = await tx.getFirstAsync<any>('SELECT * FROM items WHERE cardId=? AND lang=? AND variantKey=? AND condition=? AND grader=? AND grade=? AND id != ?', [cur.cardId, cur.lang, e.variantKey, cond, e.grader, grade, id]);
    const printingChanged = cur.variantKey !== e.variantKey || cur.grader !== e.grader || cur.grade !== grade;
    // A market price belongs to one printing of a raw card, so it cannot follow the card to another. A typed price is kept.
    // A looked-up price belongs to one printing and condition, so it stays behind too. It is still in the price history.
    const moved = printingChanged || cur.condition !== cond;
    const checked = isChecked(cur.priceSource);
    const dropPrice = (printingChanged && cur.priceBasis === 'market') || (moved && checked);
    if (twin) {
      await tx.runAsync('UPDATE lots SET itemId=? WHERE itemId=?', [twin.id, id]);
      if (cur.priceBasis === 'manual' && !checked && twin.priceBasis !== 'manual')
        await tx.runAsync(`UPDATE items SET price=?, currency=?, priceBasis='manual', priceSource='manual', priceUpdatedAt=?, priceMissing=0, manualNote=?, manualUrl=? WHERE id=?`, [cur.price, cur.currency, cur.priceUpdatedAt, cur.manualNote, cur.manualUrl, twin.id]);
      await tx.runAsync('UPDATE items SET location=COALESCE(?, location), notes=COALESCE(?, notes) WHERE id=?', [e.location, e.notes, twin.id]);
      await tx.runAsync('DELETE FROM items WHERE id=?', [id]);
      result = twin.id;
      return;
    }
    const unknown = e.variantKey === 'unknown';
    await tx.runAsync('UPDATE items SET variantKey=?, variantLabel=?, condition=?, grader=?, grade=?, location=?, notes=?, needsReview=?, reviewNote=CASE WHEN ? THEN reviewNote ELSE NULL END WHERE id=?',
      [e.variantKey, e.variantLabel, cond, e.grader, grade, e.location, e.notes, unknown ? 1 : 0, unknown ? 1 : 0, id]);
    if (dropPrice) await clearPrice(tx, id);
    if (moved) await applyCheck(tx, { cardId: cur.cardId, lang: cur.lang, variantKey: e.variantKey, condition: cond, grader: e.grader, grade }, 'market');
  });
  return result;
}

/** Prices the user looked up: typed in from TCGplayer or eBay, or fetched from JustTCG with their own key. */
export const isChecked = (priceSource: string | null) => !!priceSource?.startsWith('checked-');
const clearPrice = (tx: Db, id: number) => tx.runAsync('UPDATE items SET price=NULL, currency=NULL, priceBasis=NULL, priceSource=NULL, priceUpdatedAt=NULL, priceCheckedAt=NULL, priceMissing=0, manualNote=NULL, manualUrl=NULL WHERE id=?', [id]);
const KEY = 'cardId=? AND lang=? AND variantKey=? AND condition=? AND grader=? AND grade=?';
const keyOf = (k: CheckKey): SqlValue[] => [k.cardId, k.lang, k.variantKey, k.condition, k.grader, k.grade];
const check = (r: any): Check => ({ ...r, used: !!r.used });

export const latestCheck = async (db: Db, k: CheckKey): Promise<Check | null> => { const r = await db.getFirstAsync<any>(`SELECT * FROM checks WHERE ${KEY} AND used=1 ORDER BY checkedAt DESC, id DESC`, keyOf(k)); return r ? check(r) : null; };
export const listChecks = async (db: Db, cardId: string, lang: string, variantKey: string): Promise<Check[]> => (await db.getAllAsync<any>('SELECT * FROM checks WHERE cardId=? AND lang=? AND variantKey=? ORDER BY checkedAt DESC, id DESC', [cardId, lang, variantKey])).map(check);

/**
 * Gives the matching binder entry its newest looked-up price. Says whether it did.
 * 'any' may replace every price and is only for a save the user just made. 'market' leaves a typed price alone.
 * 'checked' only touches an entry that already uses a looked-up price.
 */
async function applyCheck(tx: Db, k: CheckKey, over: 'any' | 'market' | 'checked'): Promise<boolean> {
  if (k.variantKey === 'unknown') return false;
  const i = await tx.getFirstAsync<{ id: number; priceSource: string | null; priceBasis: string | null }>(`SELECT id, priceSource, priceBasis FROM items WHERE ${KEY}`, keyOf(k));
  if (!i || (over === 'checked' && !isChecked(i.priceSource)) || (over === 'market' && i.priceBasis === 'manual' && !isChecked(i.priceSource))) return false;
  const c = await latestCheck(tx, k);
  if (!c) { if (over === 'checked') await clearPrice(tx, i.id); return false; }
  await writeManual(tx, i.id, c, `checked-${c.source}`, c.checkedAt);
  return true;
}

const checkAmount = (n: number) => { if (!Number.isFinite(n) || n <= 0) throw new Error('Enter a price above zero.'); };
/** Records a looked-up price. With `use`, it also becomes the value of the matching card, now or when one is added later. */
export async function saveCheck(db: Db, k: CheckKey, c: { source: CheckSource; amount: number; currency: string; use: boolean }, at = new Date().toISOString()): Promise<boolean> {
  checkAmount(c.amount);
  if (k.variantKey === 'unknown') throw new Error('Choose which printing this is first.');
  let applied = false;
  await db.withExclusiveTransactionAsync(async (tx) => {
    // JustTCG's free plan doesn't include keeping old prices, so only the latest one stays
    if (c.source === 'justtcg') await tx.runAsync(`DELETE FROM checks WHERE ${KEY} AND source='justtcg'`, keyOf(k));
    await tx.runAsync('INSERT INTO checks (cardId, lang, variantKey, condition, grader, grade, source, amount, currency, checkedAt, used) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [...keyOf(k), c.source, c.amount, c.currency, at, c.use ? 1 : 0]);
    if (c.use) applied = await applyCheck(tx, k, 'any');
  });
  return applied;
}
/** Corrects a record, and the card value that came from it. */
export async function editCheck(db: Db, id: number, e: { amount: number; currency: string; condition: Condition }) {
  checkAmount(e.amount);
  await db.withExclusiveTransactionAsync(async (tx) => {
    const old = await tx.getFirstAsync<any>('SELECT * FROM checks WHERE id=?', [id]);
    if (!old) return;
    const condition = old.grader ? old.condition : e.condition;
    await tx.runAsync('UPDATE checks SET amount=?, currency=?, condition=? WHERE id=?', [e.amount, e.currency, condition, id]);
    await applyCheck(tx, old, 'checked');
    if (condition !== old.condition && old.used) await applyCheck(tx, { ...old, condition }, 'market');
  });
}
/** Deletes a record. A card valued by it goes back to the record before, or to no price if there is none. */
export async function deleteCheck(db: Db, id: number) {
  await db.withExclusiveTransactionAsync(async (tx) => {
    const old = await tx.getFirstAsync<any>('SELECT * FROM checks WHERE id=?', [id]);
    if (!old) return;
    await tx.runAsync('DELETE FROM checks WHERE id=?', [id]);
    await applyCheck(tx, old, 'checked');
  });
}

export async function recordQuotes(db: Db, card: { cardId: string; lang: string }, quotes: { variantKey: string; quote: Quote }[], day = today()) {
  for (const { variantKey, quote: q } of quotes)
    await db.runAsync('INSERT INTO price_history VALUES (?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET amount=excluded.amount, currency=excluded.currency', [card.cardId, card.lang, variantKey, q.source, day, q.amount, q.currency]);
}
export const priceHistory = (db: Db, cardId: string, lang: string, variantKey: string, source: string) =>
  db.getAllAsync<{ day: string; amount: number; currency: string }>('SELECT day, amount, currency FROM price_history WHERE cardId=? AND lang=? AND variantKey=? AND source=? ORDER BY day', [cardId, lang, variantKey, source]);

export async function snapshot(db: Db, day = today()): Promise<Portfolio> {
  const p = summarize(await listItems(db), await listLots(db));
  await db.withExclusiveTransactionAsync(async (tx) => {
    await tx.runAsync('DELETE FROM value_history WHERE day=?', [day]);
    for (const t of p.totals) await tx.runAsync('INSERT INTO value_history VALUES (?,?,?,?,?)', [day, t.currency, t.value, t.cost, p.cards]);
  });
  return p;
}
export const valueHistory = (db: Db, currency: string) => db.getAllAsync<{ day: string; value: number }>('SELECT day, value FROM value_history WHERE currency=? ORDER BY day', [currency]);

/** Biggest price changes among owned raw cards, against the oldest price inside the window. */
export function movers(db: Db, days = 30) {
  const d = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  return db.getAllAsync<{ id: number; name: string; setName: string; num: string; setId: string; serieId: string | null; lang: 'en' | 'ja'; cardId: string; variantLabel: string; price: number; currency: string; was: number; since: string }>(
    `SELECT i.id, i.name, i.setName, i.num, i.setId, i.serieId, i.lang, i.cardId, i.variantLabel, i.price, i.currency, h.amount was, h.day since FROM items i
     JOIN price_history h ON h.cardId=i.cardId AND h.lang=i.lang AND h.variantKey=i.variantKey AND h.source=i.priceSource
       AND h.day = (SELECT MIN(day) FROM price_history x WHERE x.cardId=i.cardId AND x.lang=i.lang AND x.variantKey=i.variantKey AND x.source=i.priceSource AND x.day >= ?)
     WHERE i.priceBasis='market' AND i.priceMissing=0 AND ABS(i.price - h.amount) >= 0.01 GROUP BY i.cardId, i.lang, i.variantKey ORDER BY ABS(i.price - h.amount) DESC LIMIT 8`, [d]);
}

export const listWishes = (db: Db) => db.getAllAsync<Wish>('SELECT * FROM wishlist ORDER BY addedAt DESC');
export const addWish = (db: Db, w: Wish & { addedAt?: string }) =>
  db.runAsync('INSERT INTO wishlist (cardId,lang,variantKey,variantLabel,target,currency,name,setName,num,official,setId,serieId,price,priceCurrency,addedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET target=excluded.target, currency=excluded.currency',
    [w.cardId, w.lang, w.variantKey, w.variantLabel, w.target, w.currency, w.name, w.setName, w.num, w.official, w.setId, w.serieId, w.price, w.priceCurrency, w.addedAt ?? new Date().toISOString()]);
export const removeWish = (db: Db, w: Pick<Wish, 'cardId' | 'lang' | 'variantKey'>) => db.runAsync('DELETE FROM wishlist WHERE cardId=? AND lang=? AND variantKey=?', [w.cardId, w.lang, w.variantKey]);

export async function getSetting(db: Db, key: string) { return (await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key=?', [key]))?.value ?? null; }
export const setSetting = (db: Db, key: string, value: string) => db.runAsync('INSERT INTO settings VALUES (?,?) ON CONFLICT DO UPDATE SET value=excluded.value', [key, value]);
export { addInside };
