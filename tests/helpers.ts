import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import type { Db } from '../src/core/types';
import { serialize } from '../src/db/serialize';
import { migrate } from '../src/db/schema';

/** Behaves like expo-sqlite: exclusive transactions run on a second connection. */
export function open(file: string): Db {
  const wrap = (c: DatabaseSync): Omit<Db, 'withExclusiveTransactionAsync'> => ({
    execAsync: async (s) => { c.exec(s); },
    runAsync: async (s, p = []) => { const r = c.prepare(s).run(...p); return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) }; },
    getAllAsync: async (s, p = []) => c.prepare(s).all(...p) as any,
    getFirstAsync: async (s, p = []) => (c.prepare(s).get(...p) as any) ?? null,
  });
  const main = new DatabaseSync(file); main.exec('PRAGMA journal_mode = WAL');
  return serialize({ ...wrap(main), withExclusiveTransactionAsync: async (task) => {
    const c = new DatabaseSync(file); c.exec('BEGIN EXCLUSIVE');
    const tx: Db = { ...wrap(c), withExclusiveTransactionAsync: () => { throw new Error('nested transaction'); } };
    try { await task(tx); c.exec('COMMIT'); } catch (e) { c.exec('ROLLBACK'); throw e; } finally { c.close(); }
  } });
}
export const temp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pb-')), 'user.db');
export async function fresh() { const db = open(temp()); await migrate(db); return db; }
export function catalog() { const f = temp(); fs.copyFileSync(path.join(__dirname, '../assets/catalog.db'), f); return open(f); }

export const usd = (keys: Record<string, number>) => ({ updated: '2026-12-26T20:00:00.000Z', unit: 'USD', ...Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, { productId: 1, lowPrice: v * 0.8, midPrice: v * 1.2, highPrice: v * 3, marketPrice: v }])) });
export const eur = (o: Record<string, number>) => ({ updated: '2026-12-26T20:00:00.000Z', unit: 'EUR', ...o });

/** Fake TCGdex. `cards` maps an ID to a response, null for 404, or 'down' for a network failure. */
export function fakeFetch(cards: Record<string, any>, log: string[] = []): typeof fetch {
  return (async (url: string) => {
    log.push(String(url));
    const id = decodeURIComponent(String(url).split('/').pop()!);
    const c = String(url).endsWith('/sets') ? cards.sets : cards[id];
    if (c === 'down') throw new TypeError('Network request failed');
    if (c == null) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(c), { status: 200 });
  }) as any;
}
