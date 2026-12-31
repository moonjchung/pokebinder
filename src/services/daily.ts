import type { Daily } from '../core/prices';
import type { Db } from '../core/types';

/**
 * TCGplayer's market prices for every card, collected once a night by .github/workflows/daily-prices.yml into one file.
 * The phone keeps the last one, so prices are there without a connection. It fills in where TCGdex has no dollar price.
 */
const BASE = 'https://raw.githubusercontent.com/moonjchung/pokebinder/prices';
const AGAIN = 3_600_000;
const LEAST = 30_000;
export const openDaily = (catalog: Db) => catalog.execAsync('CREATE TABLE IF NOT EXISTS daily (tp INTEGER PRIMARY KEY, p TEXT NOT NULL)');
const meta = async (db: Db, key: string) => (await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key=?', [key]))?.value ?? null;
const keep = 'INSERT INTO meta VALUES (?, ?) ON CONFLICT DO UPDATE SET value=excluded.value';
/** When the prices on the phone were collected, or null when there are none. */
export const dailyDate = (catalog: Db) => meta(catalog, 'daily');

async function text(fetcher: typeof fetch, url: string, ms: number) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetcher(url, { signal: ctl.signal }); if (!r.ok) throw new Error(`Daily prices answered ${r.status}`); return await r.text(); } finally { clearTimeout(t); }
}
/** Downloads the file when there is a newer one. Looks at most once an hour. True when prices changed. */
export async function updateDaily(catalog: Db, fetcher: typeof fetch = (...a) => fetch(...a), now = Date.now()): Promise<boolean> {
  const tried = Number(await meta(catalog, 'dailyTried')); if (tried && now >= tried && now - tried < AGAIN) return false;
  const at = (await text(fetcher, `${BASE}/date.txt`, 8_000)).trim(); if (Number.isNaN(Date.parse(at))) throw new Error('No date');
  const had = await dailyDate(catalog);
  // The two files can be a few minutes apart in GitHub's cache, so the date inside the big one is what counts
  if (!had || Date.parse(at) > Date.parse(had)) {
    const body = await text(fetcher, `${BASE}/prices.json`, 30_000); const inside = /^\{"v":1,"at":"([^"]+)","p":\{/.exec(body)?.[1];
    if (!inside || Number.isNaN(Date.parse(inside))) throw new Error('Not a price file');
    if (had && Date.parse(inside) <= Date.parse(had)) return false;
    // All or nothing: a file cut off half way leaves the old prices in place
    await catalog.withExclusiveTransactionAsync(async (tx) => {
      await tx.runAsync('DELETE FROM daily'); const r = await tx.runAsync("INSERT INTO daily SELECT CAST(key AS INTEGER), value FROM json_each(?, '$.p')", [body]);
      if (r.changes < LEAST) throw new Error('Too few prices'); await tx.runAsync(keep, ['daily', inside]);
    });
    await catalog.runAsync(keep, ['dailyTried', String(now)]); return true;
  }
  await catalog.runAsync(keep, ['dailyTried', String(now)]); return false;
}
/** The day's prices for a few products. Null when there are none, and never an error, because this is an extra. */
export async function dailyFor(catalog: Db, products: (number | null | undefined)[]): Promise<Daily | null> {
  const ids = [...new Set(products.filter((n): n is number => !!n))]; if (!ids.length) return null;
  try {
    const at = await dailyDate(catalog); if (!at) return null;
    const rows = await catalog.getAllAsync<{ tp: number; p: string }>(`SELECT tp, p FROM daily WHERE tp IN (${ids.map(() => '?').join(',')})`, ids);
    return rows.length ? { at: new Date(at).toISOString(), of: new Map(rows.map((r) => [r.tp, JSON.parse(r.p)])) } : null;
  } catch { return null; }
}
