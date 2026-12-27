import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import type { Item } from '../core/types';
import { fold } from '../core/text';
import { money } from '../core/money';
import { changeQty, removeItem } from '../db/binder';
import { useStore, type BinderFilter } from '../store';
import { Btn, C, CardImage, Chip, ChipRow, Confirm, Dim, Empty, Field, IconBtn, Row, T, Top } from '../ui/kit';
import { cardNo } from '../ui/shared';

type Sort = 'new' | 'value' | 'name' | 'set';
const FILTERS: [BinderFilter, string][] = [['all', 'All'], ['review', 'To check'], ['unpriced', 'No price'], ['graded', 'Graded'], ['typed', 'My prices']];
const SORTS: [Sort, string][] = [['new', 'Newest'], ['value', 'Value'], ['name', 'Name'], ['set', 'Set']];

export function Binder() {
  const st = useStore(); const { width } = useWindowDimensions();
  const [q, setQ] = useState(''); const [sort, setSort] = useState<Sort>('new'); const [pages, setPages] = useState(false); const [gone, setGone] = useState<Item | null>(null);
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
  const cols = 3, w = (width - 16 * 2 - 8 * 2 - 16) / cols;
  const none = st.items.length ? <Empty title="Nothing here" body={q ? 'No card in your binder matches that.' : 'No cards in this group.'} /> : <Empty title="Your binder is empty" body="Scan a card or find one by name."><Btn kind="main" icon="scan" label="Scan cards" onPress={() => st.setTab('scan')} /></Empty>;
  return <View style={{ flex: 1 }}><Top title="Binder" right={<IconBtn name={pages ? 'list' : 'grid-outline'} label={pages ? 'Show as list' : 'Show as binder pages'} onPress={() => setPages(!pages)} />} />
    <View style={{ gap: 10, paddingBottom: 10 }}><Field style={{ paddingHorizontal: 16 }} label="Search your cards" placeholder="Name, set, number or location" value={q} onChangeText={setQ} autoCorrect={false} /><ChipRow>{FILTERS.map(([k, n]) => <Chip key={k} label={n} on={st.filter === k} onPress={() => st.setFilter(k)} />)}</ChipRow><ChipRow>{SORTS.map(([k, n]) => <Chip key={k} label={n} on={sort === k} onPress={() => setSort(k)} />)}</ChipRow></View>
    {pages ? <FlatList key="pages" data={list.reduce<Item[][]>((p, i, n) => { if (n % 9 === 0) p.push([]); p[p.length - 1].push(i); return p; }, [])} keyExtractor={(_, n) => String(n)} ListEmptyComponent={none} contentContainerStyle={{ gap: 16, padding: 16 }} renderItem={({ item: page, index }) => <View style={{ backgroundColor: C.panel, borderRadius: 14, padding: 8 }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{page.map((i) => <Pressable key={i.id} accessibilityRole="button" accessibilityLabel={`${i.name}, ${i.qty}`} onPress={() => st.push({ name: 'item', id: i.id })}><CardImage card={i} width={w} />{i.qty > 1 ? <View style={{ position: 'absolute', right: 4, bottom: 4, backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 7 }}><T style={{ color: C.onAccent, fontWeight: '800', fontSize: 13, lineHeight: 19 }}>×{i.qty}</T></View> : null}</Pressable>)}</View><Dim style={{ textAlign: 'center', marginTop: 8 }}>Page {index + 1}</Dim></View>} />
      : <FlatList key="list" data={list} keyExtractor={(i) => String(i.id)} ListEmptyComponent={none} initialNumToRender={12} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }} renderItem={({ item: i }) => <Row label={`${i.name}, ${i.setName}, ${i.qty}`} onPress={() => st.push({ name: 'item', id: i.id })}><CardImage card={i} width={52} /><View style={{ flex: 1 }}><T style={{ fontWeight: '600' }} lines={1}>{i.name}{i.lang === 'ja' && i.nameEn ? ` · ${i.nameEn}` : ''}</T><Dim lines={1}>{i.setName}, {cardNo(i)}</Dim><Dim lines={1} style={i.needsReview ? { color: C.warn } : undefined}>{i.variantLabel}, {i.grader ? `${i.grader} ${i.grade}` : i.condition}</Dim><T style={{ fontWeight: '700', color: i.price === null ? C.dim : C.text }}>{money(i.price, i.currency)}{i.qty > 1 && i.price !== null ? <Dim>  {money(i.price * i.qty, i.currency)} total</Dim> : null}{i.priceMissing ? <Dim>  last known</Dim> : null}</T></View><View style={{ alignItems: 'center' }}><IconBtn tight name="add" label={`Add one ${i.name}`} onPress={() => step(i, 1)} /><T style={{ fontWeight: '700' }}>{i.qty}</T><IconBtn tight name="remove" label={`Remove one ${i.name}`} onPress={() => step(i, -1)} /></View></Row>} />}
    {gone ? <Confirm title={`Remove ${gone.name}?`} body="This is your last copy. Its purchase record and notes go too." yes="Remove" danger onClose={() => setGone(null)} onYes={async () => { await removeItem(st.user, gone.id); await st.reload(); st.say(`${gone.name} removed.`); }} /> : null}
  </View>;
}
