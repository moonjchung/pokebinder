import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { CONDITION_NAMES, type Item } from '../core/types';
import { scrollFor } from '../core/pager';
import { fold } from '../core/text';
import { isGeneralPrice, money } from '../core/money';
import { changeQty, removeItem } from '../db/binder';
import { useStore, type BinderFilter } from '../store';
import { Btn, C, CardImage, Chip, ChipRow, CondBadge, Confirm, Dim, Empty, Field, Icon, IconBtn, Ringed, Row, T } from '../ui/kit';
import { buzz, cardNo } from '../ui/shared';
import { UnderGlass, useBar } from '../ui/glass';
import { useInspect } from '../ui/Inspect';

type Sort = 'new' | 'value' | 'name' | 'set';
const FILTERS: [BinderFilter, string][] = [['all', 'All'], ['review', 'To check'], ['unpriced', 'No price'], ['graded', 'Graded'], ['typed', 'My prices']];
const SORTS: [Sort, string][] = [['new', 'Newest'], ['value', 'Value'], ['name', 'Name'], ['set', 'Set']];

const GAP = 10, GRID_GAP = 16;
/** One card in the grid. Nothing covers the art except a count when there is more than one, and a mark when it needs checking. */
const Tile = React.memo(function Tile({ i, w, open }: { i: Item; w: number; open: (id: number) => void }) {
  const state = i.grader ? `${i.grader} ${i.grade}` : CONDITION_NAMES[i.condition]; const general = isGeneralPrice(i);
  const { ref, inspect } = useInspect(i, i.variantKey, i.grader ? `${i.variantLabel}, ${i.grader} ${i.grade}` : i.variantLabel);
  return <Pressable accessibilityRole="button" accessibilityHint="Hold to inspect" onLongPress={() => { buzz(); inspect(); }} delayLongPress={350} accessibilityLabel={[i.name, cardNo(i), i.variantLabel, state, `${money(i.price, i.currency)}${general ? ' general market price' : ''}${i.priceMissing ? ', last known' : ''}`, `${i.qty} owned`, i.needsReview ? 'needs checking' : ''].filter(Boolean).join(', ')} onPress={() => open(i.id)} style={({ pressed }) => [{ width: w }, pressed && { opacity: 0.75 }]}>
    <View ref={ref} collapsable={false}><CardImage card={i} width={w} />
      {i.qty > 1 ? <View style={{ position: 'absolute', right: 5, bottom: 5, backgroundColor: C.accent, borderRadius: 11, paddingHorizontal: 8 }}><T style={{ color: C.onAccent, fontWeight: '800', fontSize: 14, lineHeight: 22 }}>×{i.qty}</T></View> : null}
      {i.needsReview ? <View style={{ position: 'absolute', left: 5, top: 5, backgroundColor: C.bg, borderRadius: 12 }}><Icon name="alert-circle" size={22} color={C.warn} /></View> : null}</View>
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 6 }}><T lines={1} style={{ flexShrink: 1, fontWeight: '800', color: i.price === null ? C.dim : C.text, fontVariant: ['tabular-nums'] }}>{money(i.price, i.currency)}</T>{general ? <Dim style={{ fontSize: 12 }}>market</Dim> : i.priceMissing ? <Dim style={{ fontSize: 12 }}>old</Dim> : null}</View>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}><CondBadge condition={i.condition} grader={i.grader} grade={i.grade} /><Dim lines={1} style={{ flex: 1, fontSize: 12 }}>{i.variantLabel}</Dim></View>
  </Pressable>;
});

export function Binder() {
  const st = useStore(); const { width } = useWindowDimensions();
  const [q, setQ] = useState(''); const [sort, setSort] = useState<Sort>('new'); const grid = st.settings.grid; const [gone, setGone] = useState<Item | null>(null);
  const { room } = useBar(); const [finding, setFinding] = useState(false); const [sorting, setSorting] = useState(false);
  const list = useMemo(() => {
    const words = fold(q).split(' ').filter(Boolean);
    const l = st.items.filter((i) => {
      if (st.filter === 'review' && !i.needsReview) return false; if (st.filter === 'unpriced' && i.price !== null) return false; if (st.filter === 'graded' && !i.grader) return false; if (st.filter === 'typed' && i.priceBasis !== 'manual') return false;
      if (!words.length) return true; const hay = fold([i.name, i.nameEn, i.setName, i.num, i.variantLabel, i.location, i.notes, i.grader, i.grade].filter(Boolean).join(' ')); return words.every((w) => hay.includes(w));
    });
    const n = (i: Item) => Number(i.num.match(/\d+/)?.[0] ?? 0);
    if (sort === 'value') l.sort((a, b) => (a.currency ?? 'zz').localeCompare(b.currency ?? 'zz') || (b.price ?? -1) * b.qty - (a.price ?? -1) * a.qty);
    if (sort === 'name') l.sort((a, b) => a.name.localeCompare(b.name) || n(a) - n(b));
    if (sort === 'set') l.sort((a, b) => a.setName.localeCompare(b.setName) || n(a) - n(b));
    return l;
  }, [st.items, st.filter, q, sort]);
  const step = async (i: Item, d: 1 | -1) => { try { if ((await changeQty(st.user, i.id, d)) === 'last') setGone(i); else await st.reload(); } catch { st.say('That change was not saved. Try again.'); } };
  const cols = Math.max(3, Math.floor((width - 32 + GAP) / (130 + GAP))), w = Math.floor((width - 32 - GAP * (cols - 1)) / cols);
  const { push, viewed } = st; const order = useRef(list); order.current = list; const open = useCallback((id: number) => push({ name: 'item', id, ids: order.current.map((i) => i.id) }), [push]);
  // Coming back from swiping through cards, show the last one that was looked at
  const scroller = useRef<FlatList<Item>>(null); const view = useRef({ y: 0, height: 0 }); const [head, setHead] = useState(126); const [first, setFirst] = useState({ mode: '', h: 0 });
  // Heights are measured, since they follow the phone's text size, and only count for the layout they were measured in
  const mode = `${grid}${cols}${width}`; const tall = first.mode === mode ? first.h : 0;
  const over = head + (grid ? 16 : 6); const size = { head: over, row: grid ? tall + GRID_GAP : tall }; const known = tall > 0;
  useEffect(() => { view.current.y = 0; }, [grid, cols]);
  useEffect(() => {
    if (st.stack.length || viewed.current === null) return;
    const n = list.findIndex((i) => i.id === viewed.current); viewed.current = null; if (n < 0 || !known) return;
    // Only the part between the glass header and the tab bar counts as seen
    const y = scrollFor(Math.floor(n / (grid ? cols : 1)), size, { y: view.current.y + head, height: view.current.height - head - room }); if (y === null) return;
    const t = setTimeout(() => scroller.current?.scrollToOffset({ offset: Math.max(0, y - head), animated: false }), 30); return () => clearTimeout(t);
  }, [st.stack.length]);
  const track = { ref: scroller, onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { view.current.y = e.nativeEvent.contentOffset.y; }, scrollEventThrottle: 32, onLayout: (e: LayoutChangeEvent) => { const h = e.nativeEvent.layout.height; if (h) view.current.height = h; },
    getItemLayout: known ? (_: unknown, index: number) => ({ index, length: size.row, offset: size.head + index * size.row }) : undefined };
  const measure = (e: LayoutChangeEvent) => { const h = e.nativeEvent.layout.height; if (h) setFirst({ mode, h }); };
  const none = st.items.length ? <Empty title="Nothing here" body={q ? 'No card in your binder matches that.' : 'No cards in this group.'} /> : <Empty title="Your binder is empty" body="Scan a card or find one by name."><Btn kind="main" icon="scan" label="Scan cards" onPress={() => st.setTab('scan')} /></Empty>;
  // The page stays clear for cards: searching and sorting open from the header
  const bar = <View style={{ gap: 10 }}>{finding || q ? <Field style={{ paddingHorizontal: 16 }} autoFocus={!q} label="Search your cards" placeholder="Name, set, number or location" value={q} onChangeText={setQ} autoCorrect={false} returnKeyType="search" /> : null}
    <ChipRow>{FILTERS.map(([k, n]) => <Chip key={k} label={n} on={st.filter === k} onPress={() => st.setFilter(k)} />)}</ChipRow>{sorting ? <ChipRow>{SORTS.map(([k, n]) => <Chip key={k} label={n} on={sort === k} onPress={() => setSort(k)} />)}</ChipRow> : null}</View>;
  const tools = <Ringed><IconBtn name="search" label={finding || q ? 'Close search' : 'Search'} on={finding || !!q} onPress={() => { setFinding(!(finding || q)); setQ(''); }} /><IconBtn name="swap-vertical" label="Sort" on={sorting} onPress={() => setSorting(!sorting)} /><IconBtn name={grid ? 'list' : 'grid-outline'} label={grid ? 'Show as list' : 'Show as grid'} onPress={() => st.set('grid', !grid)} /></Ringed>;
  return <View style={{ flex: 1 }}><UnderGlass title="Binder" right={tools} head={head} setHead={setHead} bar={bar}>
    {grid ? <FlatList {...track} key={`grid${cols}`} data={list} numColumns={cols} keyExtractor={(i) => String(i.id)} ListEmptyComponent={none} initialNumToRender={12} windowSize={7} keyboardShouldPersistTaps="handled" columnWrapperStyle={{ gap: GAP, paddingHorizontal: 16 }} contentContainerStyle={{ gap: GRID_GAP, paddingTop: over, paddingBottom: room }} renderItem={({ item, index }) => index ? <Tile i={item} w={w} open={open} /> : <View onLayout={measure}><Tile i={item} w={w} open={open} /></View>} />
      : <FlatList {...track} key="list" data={list} keyExtractor={(i) => String(i.id)} ListEmptyComponent={none} initialNumToRender={12} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: over, paddingBottom: room }} renderItem={({ item: i, index }) => <View onLayout={index ? undefined : measure}><Row label={`${i.name}, ${i.setName}, ${i.qty}`} onPress={() => open(i.id)}><CardImage card={i} width={52} /><View style={{ flex: 1 }}><T style={{ fontWeight: '600' }} lines={1}>{i.name}{i.lang === 'ja' && i.nameEn ? ` · ${i.nameEn}` : ''}</T><Dim lines={1}>{i.setName}, {cardNo(i)}</Dim><Dim lines={1} style={i.needsReview ? { color: C.warn } : undefined}>{i.variantLabel}, {i.grader ? `${i.grader} ${i.grade}` : i.condition}</Dim><T style={{ fontWeight: '700', color: i.price === null ? C.dim : C.text }}>{money(i.price, i.currency)}{i.qty > 1 && i.price !== null ? <Dim>  {money(i.price * i.qty, i.currency)} total</Dim> : null}{isGeneralPrice(i) ? <Dim>  market</Dim> : null}{i.priceMissing ? <Dim>  last known</Dim> : null}</T></View><View style={{ alignItems: 'center' }}><IconBtn tight name="add" label={`Add one ${i.name}`} onPress={() => step(i, 1)} /><T style={{ fontWeight: '700' }}>{i.qty}</T><IconBtn tight name="remove" label={`Remove one ${i.name}`} onPress={() => step(i, -1)} /></View></Row></View>} />}</UnderGlass>
    {gone ? <Confirm title={`Remove ${gone.name}?`} body="This is your last copy. Its purchase record and notes go too." yes="Remove" danger onClose={() => setGone(null)} onYes={async () => { await removeItem(st.user, gone.id); await st.reload(); st.say(`${gone.name} removed.`); }} /> : null}
  </View>;
}
