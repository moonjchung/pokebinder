import * as SQLite from 'expo-sqlite';
import type { Db } from '../core/types';
import { openDaily } from '../services/daily';
import { needsRestore, restoreNumbers } from './restore';
import { addListings } from './listings';
import { migrate } from './schema';
import { serialize } from './serialize';
import { flagGuessedPrintings } from './repair';

// Raise this number whenever assets/catalog.db is rebuilt, so phones pick up the new file
const CATALOG = 'catalog-2.db';
const SHIPPED = 'shipped.db';

export async function openAll(): Promise<{ user: Db; catalog: Db; moved: number; flagged: number }> {
  const main = await SQLite.openDatabaseAsync('pokebinder.db');
  await main.execAsync('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const user = serialize(main as unknown as Db);
  const { moved } = await migrate(user);
  await SQLite.importDatabaseFromAssetAsync(CATALOG, { assetId: require('../../assets/catalog.db') });
  const cat = await SQLite.openDatabaseAsync(CATALOG);
  await cat.execAsync('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const catalog = serialize(cat as unknown as Db);
  // Compared once with a fresh copy of the shipped list, which is deleted again
  if (await needsRestore(catalog).catch(() => false)) try {
    await SQLite.importDatabaseFromAssetAsync(SHIPPED, { assetId: require('../../assets/catalog.db'), forceOverwrite: true });
    const own = await SQLite.openDatabaseAsync(SHIPPED); try { await restoreNumbers(catalog, own as unknown as Db); } finally { await own.closeAsync(); }
  } catch { /* tried again at the next start */ } finally { await SQLite.deleteDatabaseAsync(SHIPPED).catch(() => {}); }
  // Without the extra numbers the app still works, so a failure here must not keep it from opening
  await addListings(catalog).catch(() => {}); await openDaily(catalog).catch(() => {});
  return { user, catalog, moved, flagged: await flagGuessedPrintings(user, catalog) };
}
