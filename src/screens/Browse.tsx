import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, Pressable, useWindowDimensions, View } from 'react-native';
import type { CatalogCard, CatalogSet, Lang } from '../core/types';
import { cardsInSet, getSet, listSets } from '../db/catalog';
import { getTag } from '../services/pricing';
import { useStore } from '../store';
import { look } from '../ui/looked';
import { columns, SearchTile, tileRow } from '../ui/tiles';
import { LookupSheet } from '../ui/lookup';
import { Market } from '../services/market';
import { PriceTag, useMarketState, useSeen } from '../ui/market';
import { Bar, C, CardImage, Dim, Empty, FlagSwap, IconBtn, Notice, Row, T, Top } from '../ui/kit';
import { tucks, useDock } from '../ui/dock';
import { UnderGlass, useBar } from '../ui/glass';
import { CardLine, niceDate, useSearch } from '../ui/shared';

const useOwned = (lang: Lang) => { const { items } = useStore(); return useMemo(() => { const m = new Map<string, Map<string, number>>(); for (const i of items) if (i.lang === lang) { const s = m.get(i.setId) ?? new Map(); s.set(i.cardId, (s.get(i.cardId) ?? 0) + i.qty); m.set(i.setId, s); } return m; }, [items, lang]); };

export function Browse() {
  const st = useStore(); const f = useSearch(st.settings.lang); const { room } = useBar(); const [head, setHead] = useState(60); const pad = { paddingTop: head + 8, paddingBottom: room };
  const [sets, setSets] = useState<CatalogSet[]>([]); const owned = useOwned(f.lang);
  useEffect(() => { listSets(st.catalog, f.lang).then(setSets); }, [st.catalog, f.lang]);
  const list = useMemo(() => [...sets.filter((s) => owned.has(s.id)), ...sets.filter((s) => !owned.has(s.id))], [sets, owned]);
  const swap = () => { const l = f.lang === 'ja' ? 'en' : 'ja'; f.setLang(l); st.set('lang', l); };
  const grid = st.settings.searchGrid; const { width } = useWindowDimensions(); const { cols, w } = columns(width);
  useDock([{ id: 'find', label: 'Name or number', input: { value: f.q, onChange: f.setQ, placeholder: f.lang === 'ja' ? 'リザードン or 006/165' : 'Charizard 223/197' } },
    ...(f.result ? [{ id: 'view', icon: grid ? 'list' as const : 'grid-outline' as const, label: grid ? 'Show as list' : 'Show as grid', onPress: () => st.set('searchGrid', !grid) }] : []),
    { id: 'lang', w: 76, label: f.lang === 'ja' ? 'Card language: Japanese. Switch to English' : 'Card language: English. Switch to Japanese', onPress: swap, node: <FlagSwap lang={f.lang} /> }]);
  const [pricing, setPricing] = useState<CatalogCard | null>(null); const open = useCallback((c: CatalogCard) => { Keyboard.dismiss(); look(c, true); setPricing(c); }, []);
  const { user, catalog, client, push, setAdding } = st, prefer = st.settings.prefer; const market = useMemo(() => new Market(f.lang, (l, c) => getTag(user, catalog, client, l, c, prefer), prefer), [f.lang, user, catalog, client, prefer]);
  const found = f.result?.cards ?? NONE; const onSeen = useSeen(market, found, grid ? cols * 2 : 4); const visit = useCallback((c: CatalogCard) => push({ name: 'card', lang: c.lang, id: c.id }), [push]);
  const warn = f.result?.warning ? <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}><Notice>{f.result.warning}</Notice></View> : undefined;
  const count = (c: CatalogCard) => owned.get(c.setId)?.get(c.id) ?? 0;
  return <View style={{ flex: 1 }}><UnderGlass title="Browse" head={head} setHead={setHead}>
    {f.result ? <FlatList {...tucks} key={grid ? `grid${cols}` : 'list'} numColumns={grid ? cols : 1} columnWrapperStyle={grid ? tileRow : undefined} onViewableItemsChanged={onSeen} viewabilityConfig={VISIBLE} initialNumToRender={12} ListHeaderComponent={warn} contentContainerStyle={grid ? [pad, { gap: 10 }] : pad} data={f.result.cards} keyExtractor={(c) => c.id} keyboardShouldPersistTaps="handled" renderItem={({ item }) => { const n = count(item); return grid ? <SearchTile card={item} w={w} own={n} words={st.settings.words} market={market} open={visit} prices={open} add={setAdding} /> : <CardLine card={item} onPress={() => st.push({ name: 'card', lang: item.lang, id: item.id })} right={<>{n ? <Dim style={{ color: C.up }}>Own {n}</Dim> : null}<PriceTag card={item} market={market} onPress={open} /><IconBtn name="add-circle" color={C.accent} label={`Add ${item.name}`} onPress={() => st.setAdding(item)} /></>} />; }} ListEmptyComponent={<Empty title="No cards match" body="Try the name alone, or just the number on the bottom of the card." />} ListFooterComponent={f.result.more ? <Dim style={{ padding: 16, textAlign: 'center' }}>Showing the first 60. Add a number to narrow it down.</Dim> : undefined} />
      : <FlatList {...tucks} contentContainerStyle={pad} data={list} keyExtractor={(x) => x.id} keyboardShouldPersistTaps="handled" renderItem={({ item: x }) => { const have = owned.get(x.id)?.size ?? 0; return <Row label={`${x.name}, ${have} of ${x.n}`} onPress={() => st.push({ name: 'set', lang: x.lang, id: x.id })}><View style={{ flex: 1, gap: 5 }}><View style={{ flexDirection: 'row', gap: 10 }}><T style={{ flex: 1, fontWeight: '600' }} lines={1}>{x.name}</T><Dim>{have ? `${have} of ${x.n}` : `${x.n} cards`}</Dim></View>{have ? <Bar value={have / x.n} /> : null}<Dim>{[x.serie !== x.name ? x.serie : null, x.release?.slice(0, 4)].filter(Boolean).join(', ')}</Dim></View></Row>; }} />}
  </UnderGlass>{pricing ? <LookupSheet browse card={pricing} onClose={() => setPricing(null)} /> : null}</View>;
}

const NONE: CatalogCard[] = [];
let lastPrices = false;
const VISIBLE = { itemVisiblePercentThreshold: 10 };
/** The tag sits beside the card's own button, not inside it, so a screen reader finds both. */
const SetCard = React.memo(function SetCard({ c, n, w, market, open }: { c: CatalogCard; n: number; w: number; market: Market; open: (c: CatalogCard) => void }) {
  const { push } = useStore();
  return <View style={{ width: w }}><Pressable accessibilityRole="button" accessibilityLabel={`${c.name} ${c.num}, ${n ? `own ${n}` : 'missing'}`} onPress={() => push({ name: 'card', lang: c.lang, id: c.id })}><CardImage card={c} width={w} dim={!n} /><View style={{ flexDirection: 'row', marginTop: 4 }}><Dim style={{ flex: 1, fontSize: 12 }} lines={1}>{c.num} {c.name}</Dim>{n > 1 ? <Dim style={{ color: C.up, fontSize: 12 }}>×{n}</Dim> : null}</View></Pressable>
    <PriceTag card={c} market={market} onPress={open} style={{ position: 'absolute', right: 5, top: w * 1.395 - 45, maxWidth: w - 10 }} /></View>;
});

export function SetScreen({ lang, id }: { lang: Lang; id: string }) {
  const st = useStore(); const { width } = useWindowDimensions(); const { room } = useBar();
  const [set, setSet] = useState<CatalogSet | null>(null); const [cards, setCards] = useState<CatalogCard[]>([]); const [show, setShow] = useState<'all' | 'missing' | 'owned'>('all');
  useEffect(() => { getSet(st.catalog, lang, id).then(setSet); cardsInSet(st.catalog, lang, id).then(setCards); }, [st.catalog, lang, id]);
  const mine = useOwned(lang).get(id) ?? new Map<string, number>();
  const cols = Math.max(3, Math.floor(width / 150)); const w = (width - 32 - (cols - 1) * 10) / cols;
  const list = cards.filter((c) => (show === 'all' ? true : show === 'owned' ? mine.has(c.id) : !mine.has(c.id)));
  const mainHave = set?.official ? cards.filter((c) => mine.has(c.id) && /^\d+$/.test(c.num) && Number(c.num) <= set.official!).length : 0;
  // Prices start off on a new set only if they were on for the last one
  const [market] = useState(() => new Market(lang, (l, c) => getTag(st.user, st.catalog, st.client, l, c, st.settings.prefer), st.settings.prefer)); const [prices, setPrices] = useState(lastPrices); const [pricing, setPricing] = useState<CatalogCard | null>(null);
  const seen = useRef<string[]>([]); const all = useRef(list); all.current = list; const open = useCallback((c: CatalogCard) => { look(c, true); setPricing(c); }, []);
  // The next two rows are asked for as well, so scrolling slowly never shows a gap
  const ask = useCallback(() => { const l = all.current, at = l.findIndex((c) => c.id === seen.current.at(-1)); market.want([...seen.current, ...(at < 0 ? [] : l.slice(at + 1, at + 1 + cols * 2).map((c) => c.id))]); }, [market, cols]);
  const onSeen = useRef(({ viewableItems: v }: { viewableItems: { item: CatalogCard }[] }) => { seen.current = v.map((x) => x.item.id); askNow.current(); }).current; const askNow = useRef(ask); askNow.current = ask;
  useEffect(() => { lastPrices = prices; market.turn(prices); if (prices) ask(); return () => market.turn(false); }, [prices, market]);
  const lost = useMarketState(market, () => market.lost);
  return <View style={{ flex: 1 }}><Top title={set?.name ?? ''} onBack={st.pop} dock={[...([['all', 'All'], ['missing', 'Missing'], ['owned', 'Owned']] as const).map(([k, label]) => ({ id: k, label, text: true, grow: true, on: show === k, onPress: () => setShow(k) })), { id: 'prices', icon: 'pricetag-outline', label: prices ? 'Hide prices' : 'Show prices', on: prices, onPress: () => setPrices(!prices) }]} />
    <FlatList {...tucks} key={cols} onViewableItemsChanged={onSeen} viewabilityConfig={VISIBLE} data={list} numColumns={cols} keyExtractor={(c) => c.id} initialNumToRender={15} windowSize={7} columnWrapperStyle={{ gap: 10, paddingHorizontal: 16 }} contentContainerStyle={{ gap: 14, paddingBottom: room }}
      ListHeaderComponent={<View style={{ paddingHorizontal: 16, gap: 10 }}><T>{mine.size} of {cards.length} collected</T><Bar value={cards.length ? mine.size / cards.length : 0} />{set?.official && set.official < cards.length ? <Dim>{mainHave} of {set.official} in the main set, {cards.length - set.official} extra</Dim> : null}{set?.release ? <Dim>Released {niceDate(set.release)}</Dim> : null}{prices ? <Dim>{lost ? "You're offline, so some prices are old or missing." : 'Market prices, for any condition. Tap one for more.'}</Dim> : null}</View>}
      ListEmptyComponent={cards.length ? <Empty title={show === 'missing' ? 'Set complete' : 'None yet'} body={show === 'missing' ? 'You have every card in this set.' : 'Cards you own from this set show up here.'} /> : undefined}
      renderItem={({ item: c }) => <SetCard c={c} n={mine.get(c.id) ?? 0} w={w} market={market} open={open} />} />
    {pricing ? <LookupSheet browse card={pricing} onClose={() => setPricing(null)} /> : null}</View>;
}

