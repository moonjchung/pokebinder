import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, useWindowDimensions, View } from 'react-native';
import type { CatalogCard, CheckSource, Lang, Wish } from '../core/types';
import { bestQuote, quotesFor } from '../core/prices';
import { money, parseAmount } from '../core/money';
import { addWish, listWishes, priceHistory, removeWish } from '../db/binder';
import { getCard } from '../db/catalog';
import { ebaySoldUrl, tcgplayerUrl } from '../services/tcgdex';
import { useStore } from '../store';
import { InspectPicture } from '../ui/Inspect';
import { CheckHistory } from '../ui/checks';
import { Btn, C, CardImage, Chip, Chips, Dim, Empty, Field, H, Icon, IconBtn, LineChart, Notice, Panel, Round, Row, Sheet, T, Top } from '../ui/kit';
import { look as lookedAt } from '../ui/looked';
import { LookupSheet } from '../ui/lookup';
import { columns, tileRow, WishTile } from '../ui/tiles';
import { reached } from '../core/wish';
import { tucks } from '../ui/dock';
import { useBar, useGlow } from '../ui/glass';
import { glass } from '../ui/theme';
import { cardNo, CurrencyChips, niceDate, printingsOf, QuoteText, SOURCE, useLive } from '../ui/shared';

export function CardScreen({ lang, id }: { lang: Lang; id: string }) {
  const st = useStore(); const { width } = useWindowDimensions(); const { room } = useBar();
  const [card, setCard] = useState<CatalogCard | null>(null); const [sel, setSel] = useState<string | null>(null);
  const [past, setPast] = useState<{ of: string; points: { day: string; v: number; currency: string }[] } | null>(null); const [wishes, setWishes] = useState<Wish[]>([]); const [wishing, setWishing] = useState(false); const [pricing, setPricing] = useState(false);
  const { res, again } = useLive(lang, id); useGlow(card);
  useEffect(() => { getCard(st.catalog, lang, id).then(setCard); listWishes(st.user).then(setWishes); }, [st.catalog, st.user, lang, id]);
  const options = card ? printingsOf(card, res?.live) : []; const v = options.find((x) => x.key === sel) ?? options[0];
  const quotes = v && res?.live ? quotesFor(v.key, res.live) : []; const best = bestQuote(quotes, st.settings.prefer);
  useEffect(() => { if (v && best) priceHistory(st.user, id, lang, v.key, best.source).then((h) => setPast({ of: `${v.key} ${best.source}`, points: h.map((x) => ({ day: x.day, v: x.amount, currency: x.currency })) })); else setPast(null); }, [st.user, id, lang, v?.key, best?.source, res]);
  // The chart of the last printing is still here for a moment after another is picked, which may have no price at all
  const hist = v && best && past?.of === `${v.key} ${best.source}` ? past.points : [];
  if (!card) return <Top title="" onBack={st.pop} />;
  const mine = st.items.filter((i) => i.cardId === id && i.lang === lang); const wish = wishes.find((w) => w.cardId === id && w.lang === lang && w.variantKey === v?.key);
  // Nothing here says which copy the user means, so the pop-up asks for the condition, and for the printing unless one was picked
  const look = (source: CheckSource, url: string) => st.startCheck({ source, cardId: card.id, lang, name: card.name, printings: options.map((o) => ({ key: o.key, label: o.label })), variantKey: options.length === 1 ? options[0].key : sel, condition: null, grader: '', grade: '' }, url);
  const big = Math.min(width * 0.62, 280);
  return <View style={{ flex: 1 }}><Top title={card.name} onBack={st.pop} dock={[{ id: 'add', icon: 'add', label: 'Add to binder', text: true, main: true, grow: true, onPress: () => st.setAdding(card) }, { id: 'wish', icon: wish ? 'heart' : 'heart-outline', tone: wish ? C.down : undefined, label: wish ? 'Remove from wishlist' : 'Add to wishlist', onPress: async () => { if (wish) { await removeWish(st.user, wish); setWishes(await listWishes(st.user)); st.say('Removed from wishlist.'); } else setWishing(true); } }]} />
    <ScrollView {...tucks} contentContainerStyle={{ paddingBottom: room }}>
      <View style={{ alignItems: 'center', paddingVertical: 8 }}><InspectPicture style={{ alignSelf: 'center' }} card={card} variantKey={v?.key ?? ''} label={v?.label ?? card.setName} width={big} /></View>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1, gap: 2 }}>{card.nameEn && lang === 'ja' ? <T>{card.nameEn}</T> : null}<T>{card.setName}, {cardNo(card)}</T><Dim>{[card.rarity, card.ill ? `Art by ${card.ill}` : null].filter(Boolean).join('. ')}</Dim></View><Round name="pricetag-outline" label="Prices for every condition" onPress={() => { lookedAt(card, true); setPricing(true); }} /></View>
      <View style={[glass, { marginHorizontal: 16, marginTop: 18, borderRadius: 22, paddingVertical: 14 }]}><H style={{ marginHorizontal: 16 }}>Printings and prices</H>
      {!res ? <View style={{ flexDirection: 'row', gap: 10, padding: 16 }}><ActivityIndicator color={C.dim} /><Dim>Getting prices</Dim></View> : null}
      {res && res.state !== 'fresh' ? <View style={{ padding: 16, gap: 10 }}><Notice>{res.state === 'saved' ? `You're offline. These prices are from ${niceDate(new Date(res.fetchedAt!).toISOString())}.` : res.state === 'missing' ? 'The price service does not have this card yet.' : 'Prices need a connection. Everything else works offline.'}</Notice><Btn label="Try again" icon="refresh" onPress={again} /></View> : null}
      {options.map((o) => { const qs = res?.live ? quotesFor(o.key, res.live) : []; const on = o.key === v?.key; return <Row key={o.key} label={o.label} onPress={() => setSel(o.key)}><Icon name={on ? 'radio-button-on' : 'radio-button-off'} color={on ? C.accent : C.dim} size={20} /><T style={{ flex: 1 }}>{o.label}</T><View style={{ flexDirection: 'row', gap: 18 }}>{qs.length ? qs.map((q) => <QuoteText key={q.source} quote={q} />) : res ? <QuoteText quote={null} state={res.state} /> : null}</View></Row>; })}
      {!card.variants.length && !res?.live?.variants.length ? <Dim style={{ paddingHorizontal: 16 }}>The catalog doesn't list this card's printings, so check yours before adding it.</Dim> : null}
      {best ? <Dim style={{ paddingHorizontal: 16, marginTop: 6 }}>Market prices for raw cards. The sources don't say which condition.{best.updated ? ` Updated ${niceDate(best.updated)}.` : ''}</Dim> : null}
      {hist.length > 1 ? <View style={{ paddingHorizontal: 16, marginTop: 16 }}><T>{v!.label}, {SOURCE[best!.source]}</T><LineChart points={hist} width={Math.min(width, 640) - 66} /><Dim>{niceDate(hist[0].day)}: {money(hist[0].v, hist[0].currency)}. Now: {money(hist[hist.length - 1].v, hist[0].currency)}.</Dim></View> : null}</View>
      <View style={{ padding: 16, gap: 10 }}><Btn icon="open-outline" label="See sold prices on eBay" onPress={() => look('ebay', ebaySoldUrl({ ...card, variantLabel: v?.label }))} />{v ? <Btn icon="open-outline" label="See prices on TCGplayer" onPress={() => look('tcgplayer', tcgplayerUrl({ ...card, variants: options, tp: card.tp ?? res?.live?.tp ?? null }, v.key))} /> : null}</View>
      {v ? <CheckHistory style={{ marginHorizontal: 16, marginBottom: 16 }} cardId={id} lang={lang} variantKey={v.key} /> : null}
      {mine.length ? <Panel title="In your binder" style={{ marginHorizontal: 16 }}>{mine.map((i) => <Row key={i.id} label={`${i.variantLabel}, ${i.qty}`} onPress={() => st.push({ name: 'item', id: i.id })}><View style={{ flex: 1 }}><T>{i.variantLabel}</T><Dim>{i.grader ? `${i.grader} ${i.grade}` : i.condition}</Dim></View><T style={{ fontWeight: '700' }}>×{i.qty}</T><Icon name="chevron-forward" size={18} color={C.dim} /></Row>)}</Panel> : null}
    </ScrollView>
    {pricing ? <LookupSheet browse card={card} start={{ key: v?.key ?? null, condition: null }} onClose={() => setPricing(false)} /> : null}
    {wishing && v ? <WishSheet card={card} vKey={v.key} vLabel={v.label} currency={best?.currency ?? 'USD'} price={best?.amount ?? null} onClose={() => setWishing(false)} onSaved={async () => { setWishes(await listWishes(st.user)); setWishing(false); st.say('Added to wishlist.'); }} /> : null}
  </View>;
}

function WishSheet({ card, vKey, vLabel, currency, price, onClose, onSaved }: { card: CatalogCard; vKey: string; vLabel: string; currency: string; price: number | null; onClose: () => void; onSaved: () => void }) {
  const st = useStore(); const [t, setT] = useState(''); const [bad, setBad] = useState(false);
  return <Sheet title="Add to wishlist" onClose={onClose} footer={<Btn kind="main" label="Save" onPress={async () => { const n = parseAmount(t); if (n === undefined) return setBad(true); await addWish(st.user, { cardId: card.id, lang: card.lang, variantKey: vKey, variantLabel: vLabel, target: n, currency, name: card.name, setName: card.setName, num: card.num, official: card.official, setId: card.setId, serieId: card.serieId, price, priceCurrency: price === null ? null : currency }); onSaved(); }} />}>
    <T>{card.name}, {vLabel}</T><Field label={`Tell me when it costs this or less (${currency})`} placeholder="Optional" keyboardType="decimal-pad" value={t} onChangeText={setT} hint={bad ? 'Enter a number, like 12.50.' : price ? `Now ${money(price, currency)}. Checked whenever prices update.` : 'Checked whenever prices update.'} /></Sheet>;
}

export function Wishlist() {
  const st = useStore(); const { room } = useBar(); const { width } = useWindowDimensions(); const { cols, w } = columns(width); const [list, setList] = useState<Wish[] | null>(null); const grid = st.settings.wishGrid; const { user, push, say } = st;
  const load = useCallback(() => listWishes(user).then(setList), [user]); useEffect(() => { void load(); }, [st.items, load]);
  const open = useCallback((x: Wish) => push({ name: 'card', lang: x.lang, id: x.cardId }), [push]); const remove = useCallback(async (x: Wish) => { await removeWish(user, x); await load(); say('Removed from wishlist.'); }, [user, load, say]);
  return <View style={{ flex: 1 }}><Top title="Wishlist" onBack={st.pop} sub={list?.length ? <Dim>{list.length} {list.length === 1 ? 'card' : 'cards'}</Dim> : null} dock={list?.length ? [{ id: 'view', end: true, icon: grid ? 'list' : 'grid-outline', label: grid ? 'Show as list' : 'Show as grid', onPress: () => st.set('wishGrid', !grid) }] : []} />
    <FlatList {...tucks} key={grid ? `grid${cols}` : 'list'} data={list ?? []} numColumns={grid ? cols : 1} columnWrapperStyle={grid ? tileRow : undefined} keyExtractor={(x) => `${x.lang} ${x.cardId} ${x.variantKey}`} contentContainerStyle={{ paddingBottom: room, gap: grid ? 10 : 0 }}
      ListEmptyComponent={list ? <Empty title="Nothing here yet" body="Open a card and tap the heart. You can set the price you're waiting for." /> : undefined}
      renderItem={({ item: x }) => { if (grid) return <WishTile wish={x} w={w} words={st.settings.words} open={open} remove={remove} />; const hit = reached(x); return <Row label={x.name} onPress={() => open(x)}><CardImage card={x} width={46} /><View style={{ flex: 1 }}><T lines={1}>{x.name}</T><Dim lines={1}>{x.setName}, {x.num}, {x.variantLabel}</Dim>{x.target !== null ? <Dim style={hit ? { color: C.up } : undefined}>{hit ? 'At your price of' : 'Waiting for'} {money(x.target, x.currency)}</Dim> : null}</View><T style={{ fontWeight: '700' }}>{money(x.price, x.priceCurrency)}</T><IconBtn name="heart" color={C.down} label={`Remove ${x.name}`} onPress={() => void remove(x)} /></Row>; }} /></View>;
}
