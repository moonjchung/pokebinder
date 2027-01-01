import type { CatalogCard, CatalogSet, Db, Lang, RawVariant, SqlValue } from '../core/types';
import { fold, numKey, parseQuery } from '../core/text';
import { toVariants } from '../core/variants';
import { Unpictured } from '../core/careful';
import { rank, type MatchResult, type ScanClues } from '../core/match';

const SELECT = `SELECT c.*, s.name setName, s.serieId, s.official, s.release, s.abbr setAbbr FROM cards c JOIN sets s ON s.lang = c.lang AND s.id = c.setId`;
const row = (r: any): CatalogCard => {
  const { vs, search, ord, numKey: _n, ...rest } = r;
  return { ...rest, variants: toVariants(JSON.parse(vs) as RawVariant[]) };
};
const like = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;

export const getCard = async (db: Db, lang: Lang, id: string) => { const r = await db.getFirstAsync<any>(`${SELECT} WHERE c.lang=? AND c.id=?`, [lang, id]); return r ? row(r) : null; };
export const listSets = (db: Db, lang: Lang) => db.getAllAsync<CatalogSet>('SELECT * FROM sets WHERE lang=? ORDER BY release DESC, id DESC', [lang]);
export const getSet = (db: Db, lang: Lang, id: string) => db.getFirstAsync<CatalogSet>('SELECT * FROM sets WHERE lang=? AND id=?', [lang, id]);
export const cardsInSet = async (db: Db, lang: Lang, setId: string) => (await db.getAllAsync<any>(`${SELECT} WHERE c.lang=? AND c.setId=? ORDER BY c.ord, c.num`, [lang, setId])).map(row);
export const builtOn = async (db: Db) => (await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key='built'"))?.value ?? null;

export type SearchResult = { cards: CatalogCard[]; warning: string | null; more: boolean };

/** Offline search. A set size that matches nothing is reported, never quietly ignored. */
export async function search(db: Db, raw: string, lang: Lang, limit = 60): Promise<SearchResult> {
  const q = parseQuery(raw);
  if (!q.name && !q.num) return { cards: [], warning: null, more: false };
  const run = async (name: string, num: string | null, denom: string | null) => {
    const where = ['c.lang=?']; const p: SqlValue[] = [lang];
    // Latin words match from the start of a word; Japanese has no spaces, so it matches anywhere
    for (const w of fold(name).split(' ').filter(Boolean)) { where.push("(' ' || c.search) LIKE ? ESCAPE '\\'"); p.push(/^[\x00-\x7f]/.test(w) ? like(' ' + w) : like(w)); }
    if (num) { where.push('c.numKey=?'); p.push(numKey(num)); }
    if (denom && /^\d+$/.test(denom)) { where.push('s.official=?'); p.push(Number(denom)); }
    const f = fold(name);
    p.push(f, f + '%', limit + 1);
    return (await db.getAllAsync<any>(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY (c.search = ?) DESC, (c.search LIKE ?) DESC, s.release DESC, c.ord LIMIT ?`, p)).map(row);
  };
  let cards = await run(q.name, q.num, q.denom);
  let warning: string | null = null;
  if (!cards.length && q.num && q.denom && /^\d+$/.test(q.denom)) {
    cards = await run(q.name, q.num, null);
    if (cards.length) warning = `No set of ${q.denom} cards has this one. These have number ${q.num} but come from other sets.`;
  }
  // "Porygon2" and "Zygarde 50%" are names, not numbers
  if (!cards.length && q.num && !q.denom && q.name) cards = await run(raw, null, null);
  if (!cards.length && q.num && !q.denom && !q.name) cards = await run(raw, null, null);
  return { cards: cards.slice(0, limit), warning, more: cards.length > limit };
}

/** Every Japanese card name with a card that has no stored picture, and when those cards came out. */
export async function unpictured(db: Db): Promise<Unpictured> {
  return new Unpictured(await db.getAllAsync<{ id: string; setId: string; name: string; release: string | null }>("SELECT c.id, c.setId, c.name, s.release FROM cards c JOIN sets s ON s.lang=c.lang AND s.id=c.setId WHERE c.lang='ja'"));
}
/** Finds the scanned card using the offline catalog only. */
export async function identify(db: Db, clues: ScanClues, lang: Lang): Promise<MatchResult & { pool: CatalogCard[] }> {
  const pool = new Map<string, CatalogCard>();
  const keys = [...new Set(clues.numbers.map((n) => numKey(n.num)))].slice(0, 8);
  if (keys.length) for (const r of await db.getAllAsync<any>(`${SELECT} WHERE c.lang=? AND c.numKey IN (${keys.map(() => '?').join(',')})`, [lang, ...keys])) pool.set(r.id, row(r));
  const res = rank([...pool.values()], clues, lang);
  if (res.confident && res.exactName) return { ...res, pool: [...pool.values()] };
  for (const n of clues.names.slice(0, 3)) {
    const f = fold(n);
    if (f.length < 2) continue;
    for (const r of await db.getAllAsync<any>(`${SELECT} WHERE c.lang=? AND c.search LIKE ? ESCAPE '\\' ORDER BY s.release DESC LIMIT 60`, [lang, like(f)])) pool.set(r.id, row(r));
  }
  return { ...rank([...pool.values()], clues, lang), pool: [...pool.values()] };
}

export async function applyLive(db: Db, lang: Lang, id: string, live: { variants: RawVariant[]; rarity: string | null; tp: number | null; cm: number | null }) {
  if (!live.variants.length) return;
  const vs = live.variants.map(({ t, sub, size, st, f, tp, cm }) => ({ t, sub, size, st, f, tp, cm }));
  await db.runAsync('UPDATE cards SET vs=?, rarity=COALESCE(rarity, ?), tp=COALESCE(?, tp), cm=COALESCE(?, cm) WHERE lang=? AND id=?', [JSON.stringify(vs), live.rarity, live.tp, live.cm, lang, id]);
}

/** Adds a set released after the app was built. */
export async function addSet(db: Db, lang: Lang, raw: any): Promise<number> {
  const cards: any[] = Array.isArray(raw?.cards) ? raw.cards : [];
  if (!raw?.id || !cards.length) return 0;
  let added = 0;
  await db.withExclusiveTransactionAsync(async (tx) => {
    await tx.runAsync('INSERT INTO sets VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET n=excluded.n, official=COALESCE(excluded.official, sets.official)',
      [lang, String(raw.id), String(raw.name), raw.serie?.id ?? null, raw.serie?.name ?? null, raw.cardCount?.official ?? null, raw.releaseDate ?? null, raw.abbreviation?.official ?? raw.tcgOnline ?? null, cards.length]);
    for (const c of cards) {
      const num = String(c.localId);
      const digits = num.match(/\d+/);
      const r = await tx.runAsync('INSERT INTO cards (lang,id,setId,num,numKey,ord,name,search,vs) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
        [lang, String(c.id), String(raw.id), num, numKey(num), (/^\d/.test(num) ? 0 : 1_000_000) + (digits ? Number(digits[0]) : 0), String(c.name), fold(String(c.name)), '[]']);
      added += r.changes;
    }
  });
  return added;
}
