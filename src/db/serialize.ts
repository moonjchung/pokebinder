import type { Db } from '../core/types';

/**
 * expo-sqlite runs exclusive transactions on a second connection, so a write made at the same
 * moment on the main one fails with "database is locked". This makes writes take turns.
 */
export function serialize(db: Db): Db {
  let tail: Promise<unknown> = Promise.resolve();
  const turn = <T>(fn: () => Promise<T>): Promise<T> => { const p = tail.then(fn, fn); tail = p.catch(() => {}); return p; };
  return {
    execAsync: (sql) => turn(() => db.execAsync(sql)),
    runAsync: (sql, params = []) => turn(() => db.runAsync(sql, params)),
    getAllAsync: <T>(sql: string, params: any[] = []) => db.getAllAsync<T>(sql, params),
    getFirstAsync: <T>(sql: string, params: any[] = []) => db.getFirstAsync<T>(sql, params),
    withExclusiveTransactionAsync: (task) => turn(() => db.withExclusiveTransactionAsync(task)),
  };
}
