import * as SQLite from 'expo-sqlite';
import type { Db } from '../core/types';
import { openDaily } from '../services/daily';
import { addListings } from './listings';
import { migrate } from './schema';
import { serialize } from './serialize';
import { flagGuessedPrintings } from './repair';

// Raise this number whenever assets/catalog.db is rebuilt, so phones pick up the new file
const CATALOG = 'catalog-2.db';

export async function openAll(): Promise<{ user: Db; catalog: Db; moved: number; flagged: number }> {
  const main = await SQLite.openDatabaseAsync('pokebinder.db');
  await main.execAsync('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const user = serialize(main as unknown as Db);
  const { moved } = await migrate(user);
  await SQLite.importDatabaseFromAssetAsync(CATALOG, { assetId: require('../../assets/catalog.db') });
  const cat = await SQLite.openDatabaseAsync(CATALOG);
  await cat.execAsync('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const catalog = serialize(cat as unknown as Db);
  // Without the extra numbers the app still works, so a failure here must not keep it from opening
  await addListings(catalog).catch(() => {}); await openDaily(catalog).catch(() => {});
  return { user, catalog, moved, flagged: await flagGuessedPrintings(user, catalog) };
}
