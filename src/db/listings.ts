import type { Db } from '../core/types';
import listings from '../../assets/listings.json';

// The list is read into a table of its own first. Without that, SQLite reads all of it again for every card, which takes seconds
const SQL = 'WITH j(k, v) AS MATERIALIZED (SELECT key, value FROM json_each(?)) UPDATE cards SET tp = j.v FROM j WHERE cards.lang = ? AND cards.id = j.k AND cards.tp IS NULL';
/** Raise this whenever assets/listings.json changes, so phones take the new numbers. */
export const LISTINGS = '1';
/**
 * TCGplayer numbers for cards TCGdex has none for, made by scripts/find-listings.ts. They are added to the card list
 * on the phone, once, which keeps the sets the user fetched. A number TCGdex does give is never replaced.
 */
export async function addListings(catalog: Db): Promise<number> {
  const done = await catalog.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key='listings'"); if (done?.value === LISTINGS) return 0;
  let n = 0;
  await catalog.withExclusiveTransactionAsync(async (tx) => {
    for (const lang of ['en', 'ja'] as const) n += (await tx.runAsync(SQL, [JSON.stringify(listings[lang]), lang])).changes;
    await tx.runAsync("INSERT INTO meta VALUES ('listings', ?) ON CONFLICT DO UPDATE SET value=excluded.value", [LISTINGS]);
  });
  return n;
}
