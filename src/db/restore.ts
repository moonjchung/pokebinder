import type { Db, RawVariant } from '../core/types';
import { ordinaryListing, variantKey } from '../core/variants';

/** Raise this to have phones compare their card list with the shipped one again. */
const RESTORED = '1';
export const needsRestore = async (catalog: Db) => (await catalog.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key='restored'"))?.value !== RESTORED;
/**
 * Versions before 1.4.1 overwrote a card's printings with TCGdex's answer, and lost the TCGplayer number when that had none.
 * This puts back what the shipped list knows. It only fills gaps: nothing is replaced, and sets the user fetched stay.
 */
export async function restoreNumbers(catalog: Db, shipped: Db): Promise<number> {
  type R = { lang: string; id: string; vs: string; tp: number | null };
  const gaps = await catalog.getAllAsync<R>(`SELECT lang, id, vs, tp FROM cards WHERE (length(vs) - length(replace(vs, '"t":', ''))) / 4 > (length(vs) - length(replace(vs, '"tp":', ''))) / 5`);
  const was = new Map((await shipped.getAllAsync<R>(`WITH j(k) AS MATERIALIZED (SELECT value FROM json_each(?)) SELECT c.lang, c.id, c.vs, c.tp FROM j CROSS JOIN cards c ON c.lang = substr(j.k, 1, 2) AND c.id = substr(j.k, 4) WHERE c.vs LIKE '%"tp":%'`, [JSON.stringify(gaps.map((g) => `${g.lang}:${g.id}`))])).map((r) => [`${r.lang}:${r.id}`, r]));
  const fixed: [string, string, string, number | null][] = [];
  for (const g of gaps) {
    const o = was.get(`${g.lang}:${g.id}`); if (!o || o.vs === g.vs) continue;
    const now: RawVariant[] = JSON.parse(g.vs), old: RawVariant[] = JSON.parse(o.vs); let hit = false;
    for (const v of now) if (!v.tp) { const tp = old.find((x) => variantKey(x) === variantKey(v))?.tp; if (tp) { v.tp = tp; hit = true; } }
    // TCGdex can describe the printings differently from the shipped list. The card as a whole still has its page
    const card = g.tp ?? (now.some((v) => v.tp) ? null : ordinaryListing(old)); if (hit || card !== g.tp) fixed.push([g.lang, g.id, JSON.stringify(now), card]);
  }
  await catalog.withExclusiveTransactionAsync(async (tx) => {
    if (fixed.length) await tx.runAsync("WITH j(l, i, v, n) AS MATERIALIZED (SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3 FROM json_each(?)) UPDATE cards SET vs = j.v, tp = j.n FROM j WHERE cards.lang = j.l AND cards.id = j.i", [JSON.stringify(fixed)]);
    await tx.runAsync("INSERT INTO meta VALUES ('restored', ?) ON CONFLICT DO UPDATE SET value=excluded.value", [RESTORED]);
  });
  return fixed.length;
}
