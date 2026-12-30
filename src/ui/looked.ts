import { useSyncExternalStore } from 'react';
import { change, fresh, lookAt, parseLooked, type Looked } from '../core/looked';
import type { CatalogCard, Db } from '../core/types';
import { getSetting, setSetting } from '../db/binder';

// Kept outside the screen, like the scan list, and written down on every change
const NAME = 'looked'; let list: Looked[] = [], shown: Looked[] = []; let store: Db | null = null; const watchers = new Set<() => void>();
const put = (l: Looked[]) => { list = l; shown = l.filter((x) => !x.quiet); watchers.forEach((w) => w()); if (store) void setSetting(store, NAME, JSON.stringify(l)).catch(() => {}); };
/** Called at every start, which is also when cards older than a day are deleted. */
export async function openLooked(db: Db) { store = db; const saved = parseLooked(await getSetting(db, NAME).catch(() => null)); const l = fresh([...list, ...saved.filter((s) => !list.some((x) => x.id === s.id && x.lang === s.lang))], Date.now()); if (l.length || saved.length) put(l); }
export const useLooked = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => shown);
export const sweep = () => { const l = fresh(list, Date.now()); if (l.length !== list.length) put(l); };
export const known = (c: Pick<Looked, 'id' | 'lang'>) => list.find((x) => x.id === c.id && x.lang === c.lang) ?? null;
export const look = (c: CatalogCard, quiet = false) => put(lookAt(list, { id: c.id, lang: c.lang, name: c.name, setName: c.setName, num: c.num, official: c.official, setId: c.setId, serieId: c.serieId, at: Date.now(), variantKey: null, variantLabel: null, condition: null, ask: '', body: null, price: null, general: false, quiet }, Date.now()));
export const note = (c: Pick<Looked, 'id' | 'lang'>, p: Partial<Looked>) => put(change(list, c, p));
export const clearLooked = () => put([]);
