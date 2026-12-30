export type Lang = 'en' | 'ja';

export const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DMG'] as const;
export type Condition = (typeof CONDITIONS)[number];
export const CONDITION_NAMES: Record<Condition, string> = {
  NM: 'Near Mint', LP: 'Lightly Played', MP: 'Moderately Played', HP: 'Heavily Played', DMG: 'Damaged',
};

export const GRADERS = ['PSA', 'BGS', 'CGC', 'TAG', 'SGC', 'ACE'] as const;
export const CURRENCIES = ['USD', 'EUR', 'JPY', 'GBP', 'CAD', 'AUD'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** One physical printing, as described by TCGdex. */
export type RawVariant = {
  t: string; // normal | holo | reverse | metal | lenticular
  sub?: string; // shadowless, unlimited, ...
  size?: string; // jumbo
  st?: string[]; // 1st-edition, staff, ...
  f?: string; // cosmos, pokeball, ...
  tp?: number; // TCGplayer product
  cm?: number; // Cardmarket product
};
export type Variant = RawVariant & { key: string; label: string };

export type CatalogSet = {
  lang: Lang; id: string; name: string; serieId: string | null; serie: string | null;
  official: number | null; release: string | null; abbr: string | null; n: number;
};

export type CatalogCard = {
  lang: Lang; id: string; setId: string; num: string; name: string; nameEn: string | null;
  rarity: string | null; cat: string | null; ill: string | null;
  variants: Variant[]; // empty when the catalog does not know the printings
  tp: number | null; cm: number | null;
  setName: string; serieId: string | null; official: number | null; release: string | null; setAbbr: string | null;
};

export type PriceSource = 'tcgplayer' | 'cardmarket';
export type Quote = { source: PriceSource; amount: number; currency: 'USD' | 'EUR'; low: number | null; updated: string | null };

/** What one binder entry is worth, and where that number came from. */
export type PriceBasis = 'market' | 'manual';

export type Item = {
  id: number;
  cardId: string; lang: Lang; name: string; nameEn: string | null;
  setId: string; setName: string; num: string; official: number | null; serieId: string | null; rarity: string | null;
  variantKey: string; variantLabel: string;
  condition: Condition; // for graded cards this is always NM and is not shown
  grader: string; grade: string; // empty strings when raw
  price: number | null; currency: string | null; priceBasis: PriceBasis | null; priceSource: string | null;
  priceUpdatedAt: string | null; // when the source last changed it
  priceCheckedAt: string | null; // when we last looked
  priceMissing: boolean; // last look found nothing, so `price` is an older value
  manualNote: string | null; manualUrl: string | null;
  location: string | null; notes: string | null;
  needsReview: boolean; reviewNote: string | null;
  qty: number; costKnownQty: number;
  createdAt: string;
};

export type Lot = { id: number; itemId: number; qty: number; unitCost: number | null; currency: string | null; acquiredAt: string | null; note: string | null };
export type Wish = { cardId: string; lang: Lang; variantKey: string; variantLabel: string; target: number | null; currency: string | null; name: string; setName: string; num: string; official: number | null; setId: string; serieId: string | null; price: number | null; priceCurrency: string | null };

/** Where a price was looked up by hand. */
export type CheckSource = 'tcgplayer' | 'ebay' | 'justtcg';
/** One exact version of a card: printing plus condition, or printing plus grade. */
export type CheckKey = { cardId: string; lang: Lang; variantKey: string; condition: Condition; grader: string; grade: string };
/** A price the user looked up and typed in. `used` is false when it was saved for the record only. */
export type Check = CheckKey & { id: number; source: CheckSource; amount: number; currency: string; checkedAt: string; used: boolean };

export type SqlValue = string | number | null;
/** The part of expo-sqlite the app uses. Tests supply their own version. */
export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SqlValue[]): Promise<{ lastInsertRowId: number; changes: number }>;
  getAllAsync<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  withExclusiveTransactionAsync(task: (txn: Db) => Promise<void>): Promise<void>;
}
