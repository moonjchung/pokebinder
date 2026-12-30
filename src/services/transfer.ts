import { CONDITIONS, type Condition, type Db, type Item, type Lot, type Variant, type Wish } from '../core/types';
import { readImport, toCsv, type ImportRow } from '../core/csv';
import { fold, numKey, similarity } from '../core/text';
import { addCopies, addWish, listItems, listLots, listWishes, type NewCopy } from '../db/binder';
import { getCard, search } from '../db/catalog';

/** JustTCG prices stay on the phone. A card valued by one leaves without a price and gets the market price again after a restore. */
const fromJust = (i: { priceSource: string | null }) => i.priceSource === 'checked-justtcg';
const without = (i: Item): Item => (fromJust(i) ? { ...i, price: null, currency: null, priceBasis: null, priceSource: null, priceUpdatedAt: null, priceCheckedAt: null, priceMissing: false } : i);

export async function buildCsv(db: Db): Promise<string> {
  const items = new Map((await listItems(db)).map((i) => [i.id, without(i)]));
  const rows: unknown[][] = [['Name', 'Set', 'Card Number', 'Language', 'Printing', 'Condition', 'Grader', 'Grade', 'Quantity', 'Purchase Price', 'Purchase Currency', 'Acquired', 'Current Price', 'Price Currency', 'Price Source', 'Price Date', 'Location', 'Notes', 'Card ID', 'Printing ID']];
  for (const l of await listLots(db)) {
    const i = items.get(l.itemId);
    if (!i) continue;
    rows.push([i.name, i.setName, i.official ? `${i.num}/${i.official}` : i.num, i.lang === 'ja' ? 'Japanese' : 'English', i.variantLabel, i.grader ? '' : i.condition, i.grader, i.grade, l.qty, l.unitCost, l.currency, l.acquiredAt, i.price, i.currency, i.priceSource, i.priceUpdatedAt?.slice(0, 10), i.location, i.notes, i.cardId, i.variantKey]);
  }
  return toCsv(rows);
}

export async function buildBackup(db: Db): Promise<string> {
  return JSON.stringify({ app: 'pokebinder', version: 5, savedAt: new Date().toISOString(), items: (await listItems(db)).map(without), lots: await listLots(db), wishlist: await listWishes(db),
    prices: await db.getAllAsync('SELECT * FROM price_history'), values: await db.getAllAsync('SELECT * FROM value_history'), checks: await db.getAllAsync('SELECT cardId, lang, variantKey, condition, grader, grade, source, amount, currency, checkedAt, used FROM checks WHERE source != \'justtcg\' ORDER BY id'),
    settings: await db.getAllAsync("SELECT * FROM settings WHERE key NOT IN ('pendingCheck', 'pricedWith', 'looked')") });
}

export type Backup = { savedAt: string; items: Item[]; lots: Lot[]; wishlist: Wish[]; prices: any[]; values: any[]; checks: any[]; settings: any[] };

/** Checks a whole backup before anything is touched. */
export function readBackup(text: string): Backup {
  let b: any;
  try { b = JSON.parse(text); } catch { throw new Error('This file is not a PokéBinder backup.'); }
  if (b?.app !== 'pokebinder' || !Array.isArray(b.items) || !Array.isArray(b.lots)) throw new Error('This file is not a PokéBinder backup.');
  if (b.version > 5) throw new Error('This backup was made by a newer version of the app. Update the app first.');
  const ids = new Set<number>(); const withLots = new Set<number>(); const seen = new Set<string>();
  const num = (v: any) => v === null || v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
  b.items.forEach((i: any, n: number) => {
    const k = [i?.cardId, i?.lang, i?.variantKey, i?.condition, i?.grader, i?.grade].join('\u0000');
    if (typeof i?.id !== 'number' || typeof i.cardId !== 'string' || typeof i.name !== 'string' || typeof i.variantKey !== 'string' || !['en', 'ja'].includes(i.lang) || !(CONDITIONS as readonly string[]).includes(i.condition) || !num(i.price) || ids.has(i.id) || seen.has(k)) throw new Error(`Backup entry ${n + 1} is damaged. Nothing was changed.`);
    ids.add(i.id); seen.add(k);
  });
  b.lots.forEach((l: any, n: number) => {
    if (!ids.has(l?.itemId) || !Number.isSafeInteger(l.qty) || l.qty < 1 || !num(l.unitCost)) throw new Error(`Backup purchase ${n + 1} is damaged. Nothing was changed.`);
    withLots.add(l.itemId);
  });
  (b.checks ?? []).forEach((c: any, n: number) => {
    if (typeof c?.cardId !== 'string' || !['en', 'ja'].includes(c.lang) || typeof c.variantKey !== 'string' || !(CONDITIONS as readonly string[]).includes(c.condition) || !['tcgplayer', 'ebay'].includes(c.source) || !num(c.amount) || !c.amount || typeof c.currency !== 'string' || typeof c.checkedAt !== 'string') throw new Error(`Backup price record ${n + 1} is damaged. Nothing was changed.`);
  });
  if (withLots.size !== ids.size) throw new Error('The backup has a card with no quantity. Nothing was changed.');
  return { savedAt: String(b.savedAt ?? ''), items: b.items, lots: b.lots, wishlist: b.wishlist ?? [], prices: b.prices ?? [], values: b.values ?? [], checks: b.checks ?? [], settings: b.settings ?? [] };
}

/** Replaces the whole collection with the backup, all or nothing. */
export async function restoreBackup(db: Db, b: Backup) {
  await db.withExclusiveTransactionAsync(async (tx) => {
    await tx.execAsync('DELETE FROM lots; DELETE FROM items; DELETE FROM wishlist; DELETE FROM price_history; DELETE FROM value_history; DELETE FROM checks;');
    const cols = ['id', 'cardId', 'lang', 'name', 'nameEn', 'setId', 'setName', 'num', 'official', 'serieId', 'rarity', 'variantKey', 'variantLabel', 'condition', 'grader', 'grade', 'price', 'currency', 'priceBasis', 'priceSource', 'priceUpdatedAt', 'priceCheckedAt', 'priceMissing', 'manualNote', 'manualUrl', 'location', 'notes', 'needsReview', 'reviewNote', 'createdAt'];
    const plain = (v: any) => (typeof v === 'boolean' ? Number(v) : v ?? null);
    for (const i of b.items as any[]) await tx.runAsync(`INSERT INTO items (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((c) => c === 'grader' || c === 'grade' ? i[c] ?? '' : c === 'createdAt' ? i[c] ?? new Date().toISOString() : plain(i[c])));
    for (const l of b.lots) await tx.runAsync('INSERT INTO lots (itemId,qty,unitCost,currency,acquiredAt,note) VALUES (?,?,?,?,?,?)', [l.itemId, l.qty, l.unitCost ?? null, l.currency ?? null, l.acquiredAt ?? null, l.note ?? null]);
    for (const w of b.wishlist) await addWish(tx, { ...w, target: w.target ?? null, currency: w.currency ?? null, official: w.official ?? null, serieId: w.serieId ?? null, price: w.price ?? null, priceCurrency: w.priceCurrency ?? null });
    for (const p of b.prices) await tx.runAsync('INSERT INTO price_history VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING', [p.cardId, p.lang, p.variantKey, p.source, p.day, p.amount, p.currency]);
    for (const v of b.values) await tx.runAsync('INSERT INTO value_history VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING', [v.day, v.currency, v.value, v.cost, v.cards]);
    for (const c of b.checks) await tx.runAsync('INSERT INTO checks (cardId, lang, variantKey, condition, grader, grade, source, amount, currency, checkedAt, used) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [c.cardId, c.lang, c.variantKey, c.condition, c.grader ?? '', c.grade ?? '', c.source, c.amount, c.currency, c.checkedAt, c.used ? 1 : 0]);
    for (const s of b.settings) await tx.runAsync('INSERT INTO settings VALUES (?,?) ON CONFLICT DO UPDATE SET value=excluded.value', [s.key, s.value]);
  });
}

/** Turns "Reverse Holofoil", "Holo", "1st Edition" and so on into one of the card's own printings. */
export function matchPrinting(text: string, options: Variant[]): Variant | null {
  const t = fold(text).replace(/holofoil|foil/g, 'holo').replace(/holo holo/g, 'holo');
  if (!t) return options.length === 1 ? options[0] : null;
  const exact = options.find((v) => fold(v.label) === t);
  if (exact) return exact;
  const first = /1st|first/.test(t);
  const type = t.includes('reverse') ? 'reverse' : t.includes('holo') ? 'holo' : 'normal';
  const extra = t.replace(/reverse|holo|normal|1st|first|edition|unlimited|regular|non/g, ' ').replace(/\s+/g, ' ').trim();
  const fits = options.filter((v) => v.t === type && !!v.st?.some((s) => /1st/.test(s)) === first && (extra ? fold(v.label).includes(extra) : !v.f && !v.size && (!v.sub || v.sub === 'unlimited') && !(v.st ?? []).some((s) => !/1st/.test(s))));
  return fits.length === 1 ? fits[0] : null;
}

export type ImportPlan = { copies: NewCopy[]; unmatched: string[]; problems: string[]; unsure: number };

/** Matches a CSV from this app or another one against the catalog. Uncertain rows are listed, not guessed. */
export async function planImport(catalog: Db, text: string): Promise<ImportPlan> {
  const { rows, problems } = readImport(text);
  const plan: ImportPlan = { copies: [], unmatched: [], problems, unsure: 0 };
  for (const r of rows) {
    const card = await findCard(catalog, r);
    if (!card) { plan.unmatched.push(`Line ${r.line}: ${[r.name, r.set, r.denom ? `${r.num}/${r.denom}` : r.num].filter(Boolean).join(', ')}`); continue; }
    const v = card.variants.find((x) => x.key === r.variantKey) ?? matchPrinting(r.printing, card.variants);
    if (!v) plan.unsure++;
    plan.copies.push({ card, variantKey: v?.key ?? 'unknown', variantLabel: v?.label ?? (r.printing ? `Check printing: ${r.printing}` : 'Printing not set'), condition: r.condition as Condition, grader: r.grader, grade: r.grade, qty: r.qty, unitCost: r.cost, costCurrency: r.currency, acquiredAt: r.acquiredAt, location: r.location, notes: r.notes });
  }
  return plan;
}

async function findCard(catalog: Db, r: ImportRow) {
  if (r.cardId) { const c = await getCard(catalog, r.lang, r.cardId); if (c) return c; }
  if (!r.name) return null;
  const q = r.num ? `${r.name} ${r.num}${r.denom ? '/' + r.denom : ''}` : r.name;
  const { cards, warning } = await search(catalog, q, r.lang, 200);
  if (warning) return null;
  let pool = cards.filter((c) => (!r.num || numKey(c.num) === numKey(r.num)) && similarity(fold(c.name), fold(r.name)) >= 0.7);
  if (r.set && pool.length > 1) {
    const s = fold(r.set);
    const scored = pool.map((c) => { const n = fold(c.setName); return { c, s: n === s ? 2 : s.endsWith(n) || c.setAbbr?.toLowerCase() === s ? 1.5 : similarity(n, s) }; }).sort((a, b) => b.s - a.s);
    if (scored[0].s >= 0.75 && scored[0].s > scored[1].s) pool = [scored[0].c];
  }
  return pool.length === 1 ? pool[0] : null;
}

export const runImport = (db: Db, plan: ImportPlan) => addCopies(db, plan.copies);
