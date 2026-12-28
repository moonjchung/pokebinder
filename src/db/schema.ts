import type { Db } from '../core/types';
import { legacyVariantKey, UNKNOWN_VARIANT, variantLabel } from '../core/variants';

export const DB_VERSION = 5;

const TABLES = `
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cardId TEXT NOT NULL, lang TEXT NOT NULL, name TEXT NOT NULL, nameEn TEXT,
  setId TEXT NOT NULL, setName TEXT NOT NULL, num TEXT NOT NULL, official INTEGER, serieId TEXT, rarity TEXT,
  variantKey TEXT NOT NULL, variantLabel TEXT NOT NULL,
  condition TEXT NOT NULL, grader TEXT NOT NULL DEFAULT '', grade TEXT NOT NULL DEFAULT '',
  price REAL, currency TEXT, priceBasis TEXT, priceSource TEXT, priceUpdatedAt TEXT, priceCheckedAt TEXT, priceMissing INTEGER NOT NULL DEFAULT 0,
  manualNote TEXT, manualUrl TEXT, location TEXT, notes TEXT,
  needsReview INTEGER NOT NULL DEFAULT 0, reviewNote TEXT,
  createdAt TEXT NOT NULL,
  UNIQUE (cardId, lang, variantKey, condition, grader, grade)
);
CREATE TABLE IF NOT EXISTS lots (
  id INTEGER PRIMARY KEY AUTOINCREMENT, itemId INTEGER NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0), unitCost REAL, currency TEXT, acquiredAt TEXT, note TEXT
);
CREATE INDEX IF NOT EXISTS lots_item ON lots (itemId);
CREATE TABLE IF NOT EXISTS price_history (
  cardId TEXT NOT NULL, lang TEXT NOT NULL, variantKey TEXT NOT NULL, source TEXT NOT NULL, day TEXT NOT NULL, amount REAL NOT NULL, currency TEXT NOT NULL,
  PRIMARY KEY (cardId, lang, variantKey, source, day)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS value_history (
  day TEXT NOT NULL, currency TEXT NOT NULL, value REAL NOT NULL, cost REAL NOT NULL, cards INTEGER NOT NULL, PRIMARY KEY (day, currency)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS wishlist (
  cardId TEXT NOT NULL, lang TEXT NOT NULL, variantKey TEXT NOT NULL, variantLabel TEXT NOT NULL, target REAL, currency TEXT,
  name TEXT NOT NULL, setName TEXT NOT NULL, num TEXT NOT NULL, official INTEGER, setId TEXT NOT NULL, serieId TEXT, price REAL, priceCurrency TEXT, addedAt TEXT NOT NULL,
  PRIMARY KEY (cardId, lang, variantKey)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS card_cache (cardId TEXT NOT NULL, lang TEXT NOT NULL, json TEXT NOT NULL, fetchedAt INTEGER NOT NULL, PRIMARY KEY (cardId, lang)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cardId TEXT NOT NULL, lang TEXT NOT NULL, variantKey TEXT NOT NULL, condition TEXT NOT NULL, grader TEXT NOT NULL DEFAULT '', grade TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL, amount REAL NOT NULL CHECK (amount > 0), currency TEXT NOT NULL, checkedAt TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS checks_card ON checks (cardId, lang, variantKey);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
`;

/**
 * Opens the schema, moving any collection saved by the earlier prototypes (versions 0 to 3) or by 1.0 to 1.2 (version 4).
 * The old table is kept, renamed, so nothing is ever lost.
 */
export async function migrate(db: Db): Promise<{ moved: number }> {
  const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  if (version > DB_VERSION) throw new Error(`This collection was saved by a newer version of the app (database ${version}). Update the app to open it.`);
  if (version === DB_VERSION) return { moved: 0 };
  let moved = 0;
  await db.withExclusiveTransactionAsync(async (tx) => {
    // Version 5 only adds the table of looked-up prices, but the collection is copied first all the same
    if (version === 4) await tx.execAsync('CREATE TABLE items_backup_v4 AS SELECT * FROM items; CREATE TABLE lots_backup_v4 AS SELECT * FROM lots;');
    await tx.execAsync(TABLES);
    const old = await tx.getFirstAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'binder'");
    if (old) {
      const rows = await tx.getAllAsync<Record<string, any>>('SELECT * FROM binder');
      for (const r of rows) {
        const oldVariant = String(r.variantId ?? r.variant ?? r.printing ?? '');
        const key = legacyVariantKey(oldVariant) ?? UNKNOWN_VARIANT.key;
        const [t, sub, , st, f] = key.split('|');
        const label = key === 'unknown' ? UNKNOWN_VARIANT.label : variantLabel({ t, sub: sub || undefined, st: st ? st.split('+') : undefined, f: f || undefined });
        const cond = String(r.condition ?? 'NM').toUpperCase().replace(/^DM$/, 'DMG');
        const manual = r.priceSource === 'manual' && r.marketPrice > 0;
        const qty = Math.max(1, Math.floor(Number(r.qty) || 1));
        const cardId = String(r.cardId);
        const note = [`Moved from the earlier version of the app. Check the printing${oldVariant ? ` (it was saved as "${oldVariant}")` : ''}.`, !manual && r.marketPrice > 0 ? `Old saved price: ${r.marketPrice}.` : ''].filter(Boolean).join(' ');
        const lang = r.language === 'ja' ? 'ja' : 'en';
        await tx.runAsync(
          `INSERT INTO items (cardId, lang, name, setId, setName, num, variantKey, variantLabel, condition, price, currency, priceBasis, priceSource, priceUpdatedAt, manualNote, manualUrl, needsReview, reviewNote, createdAt)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)
           ON CONFLICT (cardId, lang, variantKey, condition, grader, grade) DO UPDATE SET reviewNote = items.reviewNote || ' ' || excluded.reviewNote`,
          [cardId, lang, String(r.name ?? ''), String(r.setId || cardId.replace(/-[^-]*$/, '')), String(r.setName ?? ''), String(r.numberDisplay ?? r.number ?? '').split('/')[0], key, label, cond,
            manual ? r.marketPrice : null, manual ? r.priceCurrency ?? 'USD' : null, manual ? 'manual' : null, manual ? 'manual' : null, manual ? r.priceFetchedAt ?? r.priceUpdatedAt ?? null : null,
            [r.manualSource, r.manualNotes].filter(Boolean).join(': ') || null, r.manualCompUrl ?? null, note, new Date().toISOString()]);
        const item = await tx.getFirstAsync<{ id: number }>("SELECT id FROM items WHERE cardId=? AND lang=? AND variantKey=? AND condition=? AND grader='' AND grade=''", [cardId, lang, key, cond]);
        await tx.runAsync('INSERT INTO lots (itemId, qty, unitCost, currency, acquiredAt) VALUES (?,?,?,?,?)', [item!.id, qty, r.purchasePrice ?? null, r.purchasePrice != null ? r.purchaseCurrency ?? 'USD' : null, r.acquiredAt ?? null]);
        moved++;
      }
      await tx.execAsync(`ALTER TABLE binder RENAME TO binder_backup_v${version}`);
    }
    await tx.execAsync(`PRAGMA user_version = ${DB_VERSION}`);
  });
  return { moved };
}
