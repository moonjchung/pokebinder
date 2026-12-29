import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { CONDITION_NAMES, type Item } from '../core/types';
import { fold } from '../core/text';
import { isGeneralPrice, money } from '../core/money';
import { changeQty, removeItem } from '../db/binder';
import { useStore, type BinderFilter } from '../store';
import { Btn, C, CardImage, Chip, ChipRow, CondBadge, Confirm, Dim, Empty, Field, Icon, IconBtn, Row, T, Top } from '../ui/kit';
import { buzz, cardNo } from '../ui/shared';
import { useInspect } from '../ui/Inspect';

type Sort = 'new' | 'value' | 'name' | 'set';
const FILTERS: [BinderFilter, string][] = [['all', 'All'], ['review', 'To check'], ['unpriced', 'No price'], ['graded', 'Graded'], ['typed', 'My prices']];
const SORTS: [Sort, string][] = [['new', 'Newest'], ['value', 'Value'], ['name', 'Name'], ['set', 'Set']];

const GAP = 10;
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
  const { push } = st; const open = useCallback((id: number) => push({ name: 'item', id }), [push]);
  const none = st.items.length ? <Empty title="Nothing here" body={q ? 'No card in your binder matches that.' : 'No cards in this group.'} /> : <Empty title="Your binder is empty" body="Scan a card or find one by name."><Btn kind="main" icon="scan" label="Scan cards" onPress={() => st.setTab('scan')} /></Empty>;
  const header = <View style={{ gap: 10, paddingBottom: 10 }}><Field style={{ paddingHorizontal: 16 }} label="Search your cards" placeholder="Name, set, number or location" value={q} onChangeText={setQ} autoCorrect={false} /><ChipRow>{FILTERS.map(([k, n]) => <Chip key={k} label={n} on={st.filter === k} onPress={() => st.setFilter(k)} />)}</ChipRow><ChipRow>{SORTS.map(([k, n]) => <Chip key={k} label={n} on={sort === k} onPress={() => setSort(k)} />)}</ChipRow></View>;
  return <View style={{ flex: 1 }}><Top title="Binder" right={<IconBtn name={grid ? 'list' : 'grid-outline'} label={grid ? 'Show as list' : 'Show as grid'} onPress={() => st.set('grid', !grid)} />} />
    {grid ? <FlatList key={`grid${cols}`} data={list} numColumns={cols} keyExtractor={(i) => String(i.id)} ListHeaderComponent={header} ListHeaderComponentStyle={{ marginBottom: 4 }} ListEmptyComponent={none} initialNumToRender={12} windowSize={7} keyboardShouldPersistTaps="handled" columnWrapperStyle={{ gap: GAP, paddingHorizontal: 16 }} contentContainerStyle={{ gap: 16, paddingBottom: 24 }} renderItem={({ item }) => <Tile i={item} w={w} open={open} />} />
      : <>{header}<FlatList key="list" data={list} keyExtractor={(i) => String(i.id)} ListEmptyComponent={none} initialNumToRender={12} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }} renderItem={({ item: i }) => <Row label={`${i.name}, ${i.setName}, ${i.qty}`} onPress={() => st.push({ name: 'item', id: i.id })}><CardImage card={i} width={52} /><View style={{ flex: 1 }}><T style={{ fontWeight: '600' }} lines={1}>{i.name}{i.lang === 'ja' && i.nameEn ? ` · ${i.nameEn}` : ''}</T><Dim lines={1}>{i.setName}, {cardNo(i)}</Dim><Dim lines={1} style={i.needsReview ? { color: C.warn } : undefined}>{i.variantLabel}, {i.grader ? `${i.grader} ${i.grade}` : i.condition}</Dim><T style={{ fontWeight: '700', color: i.price === null ? C.dim : C.text }}>{money(i.price, i.currency)}{i.qty > 1 && i.price !== null ? <Dim>  {money(i.price * i.qty, i.currency)} total</Dim> : null}{isGeneralPrice(i) ? <Dim>  market</Dim> : null}{i.priceMissing ? <Dim>  last known</Dim> : null}</T></View><View style={{ alignItems: 'center' }}><IconBtn tight name="add" label={`Add one ${i.name}`} onPress={() => step(i, 1)} /><T style={{ fontWeight: '700' }}>{i.qty}</T><IconBtn tight name="remove" label={`Remove one ${i.name}`} onPress={() => step(i, -1)} /></View></Row>} /></>}
    {gone ? <Confirm title={`Remove ${gone.name}?`} body="This is your last copy. Its purchase record and notes go too." yes="Remove" danger onClose={() => setGone(null)} onYes={async () => { await removeItem(st.user, gone.id); await st.reload(); st.say(`${gone.name} removed.`); }} /> : null}
  </View>;
}
