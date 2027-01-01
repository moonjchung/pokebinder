import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import type { CatalogCard, CheckSource, Condition, Db, Item, Lang, Lot } from './core/types';
import { summarize, type Portfolio } from './core/money';
import { openAll } from './db/open';
import * as B from './db/binder';
import { Client } from './services/tcgdex';
import { openLooked } from './ui/looked';
import type { Left } from './services/justtcg';
import { dropKey, readKey, writeKey } from './services/secret';
import type { Inspected } from './ui/Inspect';
import { updateDaily } from './services/daily';
import { refreshAll, type Prefer, type RefreshReport } from './services/pricing';

export type Tab = 'home' | 'scan' | 'browse' | 'binder';
export type BinderFilter = 'all' | 'review' | 'unpriced' | 'graded' | 'typed';
export type Route =
  | { name: 'card'; lang: Lang; id: string }
  | { name: 'set'; lang: Lang; id: string }
  | { name: 'item'; id: number; ids?: number[] }
  | { name: 'wishlist' }
  | { name: 'settings' } | { name: 'trade' };
/** The card being added, and what was already picked for it on the price panel. */
export type Adding = CatalogCard & { picked?: { key: string | null; condition: Condition | null } };
export type Settings = { prefer: Prefer; condition: Condition; offer: number; auto: boolean; lang: Lang; sound: boolean; grid: boolean; searchGrid: boolean; wishGrid: boolean; /** Names over the cards in the search and wishlist grids, not just prices. */ words: boolean; blur: boolean; /** The scanner was last left in Lookup. */ lookup: boolean };
const DEFAULTS: Settings = { lookup: false, sound: true, grid: true, searchGrid: true, wishGrid: true, words: false, blur: true, prefer: 'tcgplayer', condition: 'NM', offer: 80, auto: true, lang: 'en' };

/** A price site the user has been sent to. Kept on disk, because Android may close the app meanwhile. */
export type PendingCheck = { source: CheckSource; cardId: string; lang: Lang; name: string; printings: { key: string; label: string }[]; variantKey: string | null; condition: Condition | null; grader: string; grade: string; at: number };
const ASK_FOR = 2 * 3_600_000;
const PENDING = 'pendingCheck';
const LAUNCH_LIMIT = 5000, LAUNCH_LEAST = 1200;

type Store = {
  user: Db; catalog: Db; client: Client;
  items: Item[]; lots: Lot[]; portfolio: Portfolio; reload: () => Promise<void>;
  tab: Tab; setTab: (t: Tab) => void; stack: Route[]; push: (r: Route) => void; pop: () => void;
  /** The last card looked at from the binder, so the binder can scroll to it on the way back. */
  viewed: React.RefObject<number | null>;
  filter: BinderFilter; setFilter: (f: BinderFilter) => void;
  settings: Settings; set: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  refreshing: { done: number; total: number } | null; refresh: (quiet?: boolean, all?: boolean, onLost?: () => void) => Promise<RefreshReport | null>; lastRefresh: string | null;
  launching: boolean;
  toast: string | null; say: (m: string) => void;
  adding: Adding | null; setAdding: (c: Adding | null) => void;
  inspecting: Inspected | null; setInspecting: (c: Inspected | null) => void;
  /** The user's own JustTCG key, if they added one, and how many lookups it had left when last used. */
  justKey: string | null; setJustKey: (k: string | null) => Promise<void>; justLeft: Left | null; setJustLeft: (l: Left | null) => void;
  checking: PendingCheck | null; startCheck: (p: Omit<PendingCheck, 'at'>, url: string) => Promise<void>; endCheck: () => void;
};
const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

export function StoreProvider({ children, cover }: { children: React.ReactNode; cover: (p: { error: string | null; ready: boolean; leaving: boolean; progress: Store['refreshing']; skip: () => void }) => React.ReactNode }) {
  const [dbs, setDbs] = useState<{ user: Db; catalog: Db } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [tab, setTabRaw] = useState<Tab>('home');
  const [stack, setStack] = useState<Route[]>([]); const viewed = useRef<number | null>(null);
  const [filter, setFilter] = useState<BinderFilter>('all');
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [refreshing, setRefreshing] = useState<Store['refreshing']>(null);
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [inspecting, setInspecting] = useState<Inspected | null>(null);
  const [checking, setChecking] = useState<PendingCheck | null>(null);
  const [justKey, putKey] = useState<string | null>(null); const [justLeft, setJustLeft] = useState<Left | null>(null);
  const waiting = useRef<PendingCheck | null>(null);
  useEffect(() => { void readKey().then(putKey); }, []);
  const setJustKey = useCallback(async (k: string | null) => { if (k) await writeKey(k); else await dropKey(); putKey(k); if (!k) setJustLeft(null); }, []);
  const [launching, setLaunching] = useState(true); const opened = useRef(Date.now());
  const client = useRef(new Client()).current;
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const say = useCallback((m: string) => { setToast(m); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(null), 3500); }, []);
  const load = useCallback(async (user: Db) => { const [i, l] = [await B.listItems(user), await B.listLots(user)]; setItems(i); setLots(l); }, []);

  useEffect(() => {
    (async () => {
      try {
        const o = await openAll();
        const saved = await B.getSetting(o.user, 'settings');
        if (saved) setSettings({ ...DEFAULTS, ...JSON.parse(saved) });
        setLastRefresh(await B.getSetting(o.user, 'lastRefresh'));
        await load(o.user);
        setDbs(o); void openLooked(o.user);
        const p = await B.getSetting(o.user, PENDING).catch(() => null);
        if (p) { const c = JSON.parse(p) as PendingCheck; if (Date.now() - c.at < ASK_FOR) setChecking(c); else await B.setSetting(o.user, PENDING, ''); }
        if (o.flagged) say(`${o.flagged} ${o.flagged === 1 ? 'card needs' : 'cards need'} a printing check. See Home.`);
        if (o.moved) say(`${o.moved} cards moved from the earlier version. Please check their printings.`);
      } catch (e: any) { setError(e?.message ?? 'The collection could not be opened.'); }
    })();
  }, [load, say]);

  const reload = useCallback(async () => { if (dbs) { await load(dbs.user); await B.snapshot(dbs.user); } }, [dbs, load]);
  const set: Store['set'] = useCallback((k, v) => setSettings((s) => { const n = { ...s, [k]: v }; if (dbs) void B.setSetting(dbs.user, 'settings', JSON.stringify(n)); return n; }), [dbs]);

  // Opens a price site, then asks what was found when the user comes back
  const startCheck: Store['startCheck'] = useCallback(async (p, url) => {
    if (!dbs) return;
    const c = { ...p, at: Date.now() };
    waiting.current = c;
    await B.setSetting(dbs.user, PENDING, JSON.stringify(c)).catch(() => {});
    try { await Linking.openURL(url); } catch { waiting.current = null; void B.setSetting(dbs.user, PENDING, '').catch(() => {}); say('No browser could open that link.'); }
  }, [dbs, say]);
  const endCheck = useCallback(() => { setChecking(null); if (dbs) void B.setSetting(dbs.user, PENDING, '').catch(() => {}); }, [dbs]);
  useEffect(() => {
    let left = false;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') { left = true; return; }
      if (s !== 'active' || !left) return;
      left = false;
      const c = waiting.current; waiting.current = null;
      if (c && Date.now() - c.at < ASK_FOR) setChecking(c);
    });
    return () => sub.remove();
  }, []);

  const refresh = useCallback(async (quiet = false, all = true, onLost?: () => void) => {
    if (!dbs || busy.current) return null;
    busy.current = true; setRefreshing({ done: 0, total: 0 }); let shown = 0;
    try {
      await updateDaily(dbs.catalog).catch(() => {});
      const r = await refreshAll(dbs.user, dbs.catalog, client, settings.prefer, (done, total) => { const now = Date.now(); if (done < total && now - shown < 100) return; shown = now; setRefreshing({ done, total }); }, all, onLost);
      if (r.fetched) { const now = new Date().toISOString(); setLastRefresh(now); await B.setSetting(dbs.user, 'lastRefresh', now); }
      await load(dbs.user);
      if (r.hits.length) say(`${r.hits.length} wishlist ${r.hits.length === 1 ? 'card is' : 'cards are'} at your target price.`);
      return r;
    } catch { if (!quiet) say('Prices could not be updated. Your saved prices are unchanged.'); return null; } finally { busy.current = false; setRefreshing(null); }
  }, [dbs, client, settings.prefer, load, say]);

  // On every start, bring prices up to date behind the loading page. After a few seconds the app opens and the rest carries on.
  const started = useRef(false);
  useEffect(() => {
    if (!dbs || started.current) return;
    started.current = true;
    // No connection means nothing to wait for
    const work = new Promise<void>((done) => { if (settings.auto) void refresh(true, false, done).finally(done); else done(); });
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));
    void Promise.race([work, wait(LAUNCH_LIMIT)]).then(() => wait(LAUNCH_LEAST - (Date.now() - opened.current))).then(() => setLaunching(false));
  }, [dbs, settings.auto, refresh]);

  const setTab = useCallback((t: Tab) => { setStack([]); setTabRaw(t); }, []);
  const push = useCallback((r: Route) => setStack((s) => [...s, r]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const portfolio = useMemo(() => summarize(items, lots), [items, lots]);
  const page = dbs ? <Ctx.Provider value={{ ...dbs, client, items, lots, portfolio, reload, tab, setTab, stack, push, pop, viewed, filter, setFilter, settings, set, refreshing, refresh, lastRefresh, launching, toast, say, adding, setAdding, inspecting, setInspecting, checking, startCheck, endCheck, justKey, setJustKey, justLeft, setJustLeft }}>{children}</Ctx.Provider> : null;
  return <>{page}{cover({ error, ready: !!dbs, leaving: !!dbs && !launching, progress: refreshing, skip: () => setLaunching(false) })}</>;
}
