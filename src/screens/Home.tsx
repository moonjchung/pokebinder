import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { movers, valueHistory } from '../db/binder';
import { money, signed } from '../core/money';
import { useStore } from '../store';
import { Btn, C, CardImage, Dim, H, Icon, LineChart, Panel, Row, T, Top } from '../ui/kit';
import { FoilEdge, useBar } from '../ui/glass';
import { tucks, type Slot } from '../ui/dock';
import { glass } from '../ui/theme';
import { cardNo, niceDate } from '../ui/shared';

export function Home() {
  const st = useStore(); const { user, portfolio: p, items, refreshing } = st;
  const { width } = useWindowDimensions(); const { room } = useBar();
  const [hist, setHist] = useState<{ day: string; v: number }[]>([]);
  const [moves, setMoves] = useState<Awaited<ReturnType<typeof movers>>>([]);
  const [pick, setPick] = useState<string | null>(null);
  const main = p.totals.find((t) => t.currency === pick) ?? p.totals[0];
  useEffect(() => { if (main) valueHistory(user, main.currency).then((h) => setHist(h.map((x) => ({ day: x.day, v: x.value })))); movers(user).then(setMoves); }, [user, items, main?.currency]);
  const profit = main ? main.costValue - main.cost : 0;
  const top = useMemo(() => items.filter((i) => i.price !== null && i.currency === main?.currency).sort((a, b) => b.price! - a.price!).slice(0, 10), [items, main?.currency]);
  const go = (f: 'review' | 'unpriced') => { st.setFilter(f); st.setTab('binder'); };

  const dock: Slot[] = [{ id: 'wishlist', icon: 'heart-outline', label: 'Wishlist', text: true, grow: true, onPress: () => st.push({ name: 'wishlist' }) }, { id: 'settings', icon: 'settings-outline', label: 'Settings', text: true, grow: true, onPress: () => st.push({ name: 'settings' }) }];
  if (!items.length) return (
    <ScrollView {...tucks} contentContainerStyle={{ paddingBottom: room }}><Top title="PokéBinder" dock={dock.slice(1)} />
      <View style={{ padding: 16, gap: 14 }}><H style={{ fontSize: 26, lineHeight: 32 }}>Start your binder</H><T style={{ color: C.dim }}>Every card stays on this phone. There is no account, no ads and no limit.</T>
        <Btn kind="main" icon="scan" label="Scan cards" onPress={() => st.setTab('scan')} /><Btn icon="search" label="Find a card by name or number" onPress={() => st.setTab('browse')} /><Btn icon="download-outline" label="Import from another app" onPress={() => st.push({ name: 'settings' })} /><Btn icon="swap-horizontal" label="Trade calculator" onPress={() => st.push({ name: 'trade' })} /></View></ScrollView>);

  return (
    <ScrollView {...tucks} contentContainerStyle={{ paddingBottom: room }}>
      <Top title="PokéBinder" dock={dock} />
      <View style={[glass, { marginHorizontal: 16, marginTop: 4, borderRadius: 26, paddingVertical: 16, paddingHorizontal: 16, gap: 3 }]}><FoilEdge />
        <T style={{ fontSize: 42, lineHeight: 50, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{main ? money(main.value, main.currency) : 'No prices yet'}</T>
        <Dim>{p.cards} {p.cards === 1 ? 'card' : 'cards'}{main?.manual ? `, ${money(main.manual, main.currency)} from your own prices` : ''}</Dim>
        {main?.cost ? <T style={{ color: profit >= 0 ? C.up : C.down, fontWeight: '600' }}>{signed(profit, main.currency)} on {money(main.cost, main.currency)} spent</T> : null}
        {hist.length > 1 ? <View style={{ marginTop: 10 }}><LineChart points={hist} width={Math.min(width, 640) - 66} /><Dim>Since {niceDate(hist[0].day)}</Dim></View> : null}
      </View>
      {p.totals.length > 1 ? <View style={{ marginTop: 12 }}>{p.totals.filter((t) => t !== main).map((t) => <Row key={t.currency} label={`Show ${t.currency} total`} onPress={() => setPick(t.currency)}><T style={{ flex: 1 }}>Also priced in {t.currency}</T><T style={{ fontWeight: '700' }}>{money(t.value, t.currency)}</T><Icon name="swap-vertical" size={18} color={C.dim} /></Row>)}</View> : null}
      {main?.assumed ? <Dim style={{ paddingHorizontal: 16, marginTop: 10 }}>{money(main.assumed, main.currency)} of this is played cards counted at the general market price. They usually sell for less.</Dim> : null}

      <View style={{ marginTop: 12 }}>
        {p.review ? <Row label="Cards to check" onPress={() => go('review')}><Icon name="alert-circle" color={C.warn} /><T style={{ flex: 1 }}>{p.review} {p.review === 1 ? 'card needs' : 'cards need'} a printing check</T><Icon name="chevron-forward" size={18} color={C.dim} /></Row> : null}
        {p.unpriced ? <Row label="Cards without a price" onPress={() => go('unpriced')}><Icon name="pricetag-outline" color={C.warn} /><T style={{ flex: 1 }}>{p.unpriced} {p.unpriced === 1 ? 'card has' : 'cards have'} no price</T><Icon name="chevron-forward" size={18} color={C.dim} /></Row> : null}
      </View>
      <View style={{ paddingHorizontal: 16, marginTop: 4, gap: 8 }}><View style={{ flexDirection: 'row', gap: 10 }}><Btn kind="main" style={{ flex: 1, paddingHorizontal: 10 }} icon="refresh" label={refreshing ? `Updating ${refreshing.done} of ${refreshing.total}` : 'Update prices'} busy={!!refreshing} onPress={async () => { const r = await st.refresh(); if (r && !r.hits.length) st.say(r.failed ? `${r.updated} updated. ${r.failed} could not be reached and keep their last price.` : `${r.updated} prices updated.`); }} /><Btn style={{ flex: 1, paddingHorizontal: 10 }} icon="swap-horizontal" label="Trade calculator" onPress={() => st.push({ name: 'trade' })} /></View>{st.lastRefresh ? <Dim style={{ textAlign: 'center' }}>Last updated {niceDate(st.lastRefresh)}</Dim> : null}</View>

      {moves.length ? <Panel title="Moved in the last 30 days" style={{ marginHorizontal: 16, marginTop: 18 }}>{moves.map((m) => { const d = m.price - m.was; return <Row key={m.id} label={m.name} onPress={() => st.push({ name: 'item', id: m.id })}><CardImage card={m} width={38} /><View style={{ flex: 1 }}><T lines={1}>{m.name}</T><Dim lines={1}>{m.setName}, {m.variantLabel}</Dim></View><View style={{ alignItems: 'flex-end' }}><T style={{ color: d > 0 ? C.up : C.down, fontWeight: '700' }}>{signed(d, m.currency)}</T><Dim>{money(m.price, m.currency)}</Dim></View></Row>; })}</Panel> : null}
      {top.length ? <><H style={{ marginHorizontal: 16, marginTop: 24, marginBottom: 10 }}>Most valuable</H><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}>{top.map((i) => <Pressable key={i.id} accessibilityRole="button" accessibilityLabel={`${i.name}, ${money(i.price, i.currency)}`} onPress={() => st.push({ name: 'item', id: i.id })} style={{ width: 112 }}><CardImage card={i} width={112} /><T style={{ marginTop: 6, fontWeight: '700' }}>{money(i.price, i.currency)}</T><Dim lines={1}>{i.name}</Dim></Pressable>)}</ScrollView></> : null}
    </ScrollView>
  );
}
