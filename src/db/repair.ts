import type { Db } from '../core/types';
import { getSetting, setSetting } from './binder';

/**
 * Version 1.0 could save a card as Normal without asking, when the catalog had no printing data for it.
 * This marks those cards for checking, once. It keeps a copy of the table and changes no printing or price.
 */
export async function flagGuessedPrintings(user: Db, catalog: Db): Promise<number> {
  if (await getSetting(user, 'checkedPrintings')) return 0;
  const items = await user.getAllAsync<{ id: number; cardId: string; lang: string }>("SELECT id, cardId, lang FROM items WHERE variantKey = 'normal' AND needsReview = 0");
  const ids: number[] = [];
  for (const i of items) if (await catalog.getFirstAsync("SELECT 1 FROM cards WHERE lang=? AND id=? AND vs='[]'", [i.lang, i.cardId])) ids.push(i.id);
  if (ids.length) await user.withExclusiveTransactionAsync(async (tx) => {
    await tx.execAsync('CREATE TABLE IF NOT EXISTS items_backup_v1_0 AS SELECT * FROM items');
    for (const id of ids) await tx.runAsync('UPDATE items SET needsReview=1, reviewNote=? WHERE id=?', ['The first version may have marked this Normal without asking. Check whether yours is a reverse holo or holo.', id]);
  });
  await setSetting(user, 'checkedPrintings', '1');
  return ids.length;
}
