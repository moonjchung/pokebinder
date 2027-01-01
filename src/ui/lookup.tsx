import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { compare, hoursLeft, type Looked } from '../core/looked';
import { money, parseAmount } from '../core/money';
import { bestQuote, quotesFor } from '../core/prices';
import { CONDITION_NAMES, type CatalogCard, type CheckSource, type Condition } from '../core/types';
import { addCopies, addWish, listWishes } from '../db/binder';
import { allPrices, canSearch, pick, productsOf, searchPrices } from '../services/justtcg';
import { ebaySoldUrl, tcgplayerUrl } from '../services/tcgdex';
import { useStore } from '../store';
import { foil } from './glass';
import { Btn, C, CardImage, Chip, Chips, Confirm, Dim, Icon, Notice, Row, Sheet, T } from './kit';
import { clearLooked, known, note, useLooked } from './looked';
import { cardNo, niceDate, printingsOf, SOURCE, useLive } from './shared';
import { pill } from './theme';

const CONDS = Object.keys(CONDITION_NAMES) as Condition[];
/** The price panel of one card. Nothing is added to the binder unless "I bought it" is tapped. `from` is the saved look it was opened from. */
export function LookupSheet({ card, from = null, start, browse, onClose }: { card: CatalogCard; from?: Looked | null; /** The printing and condition it opens on. */ start?: { key: string | null; condition: Condition | null }; /** Opened from Browse: there is no seller to compare with. */ browse?: boolean; onClose: () => void }) {
  const st = useStore(); const { res } = useLive(card.lang, card.id); const live = res?.live ?? null;
  const options = printingsOf(card, live); const full = useMemo(() => ({ ...card, variants: options, tp: card.tp ?? live?.tp ?? null }), [card, live]);
  const [key, setKey] = useState<string | null>(from?.variantKey ?? start?.key ?? null); const [cond, setCond] = useState<Condition | null>(from?.condition ?? start?.condition ?? null); const [ask, setAsk] = useState(from?.ask ?? '');
  const [body, setBody] = useState<unknown>(() => { const b = known(card)?.body as { found?: string | null } | null | undefined; return b && !(b.found === null && productsOf(card).length) ? b : null; /* A search that failed says nothing once the listing is known */ }); const [err, setErr] = useState<string | null>(null); const [none, setNone] = useState(false); const [busy, setBusy] = useState(false); const [turn, setTurn] = useState(0); const [wished, setWished] = useState(false); const asked = useRef(-1);
  // Only a card with one printing gets it by itself
  const only = options.length === 1 && (card.variants.length === 1 || live) ? options[0].key : null; const vk = key ?? only; const v = options.find((o) => o.key === vk) ?? null;

  useEffect(() => {
    if (body || !st.justKey || asked.current === turn) return;
    let ids = productsOf(card); if (!ids.length) { if (!res) return; ids = productsOf(full); }
    if (!ids.length && !canSearch(card)) return setNone(true);
    asked.current = turn; setErr(null);
    // The answer is kept even if the panel is closed first, because the lookup is already used up
    (ids.length ? allPrices(st.justKey, ids) : searchPrices(st.justKey, card)).then((a) => { note(card, { body: a.body, at: Date.now() }); st.setJustLeft(a.left); setBody(a.body); }).catch((e) => setErr(e?.message ?? 'The prices could not be loaded.'));
  }, [body, st.justKey, res, turn]);

  const lost = !!body && (body as { found?: string | null }).found === null;
  const found = (c: Condition) => (body && vk ? pick(body, full, vk, c) : null);
  const now = cond ? found(cond) : null; const market = vk && live ? bestQuote(quotesFor(vk, live), st.settings.prefer) : null;
  const exact = now?.ok ? { amount: now.amount, currency: 'USD' } : null; const price = exact ?? (market ? { amount: market.amount, currency: market.currency } : null);
  const want = parseAmount(ask); const vs = compare(want, price); const name = exact ? cond : 'market';
  // Seeing a card again changes nothing on the list until something is picked, so the last seller's price isn't lost
  useEffect(() => { if (browse) return; const k = known(card); if (key || cond || ask || (k && !k.condition && !k.ask)) note(card, { variantKey: vk, variantLabel: v?.label ?? null, condition: cond, ask, price, general: !exact }); }, [vk, v?.label, cond, ask, price?.amount, price?.currency, !!exact]);
  useEffect(() => { void listWishes(st.user).then((l) => setWished(l.some((w) => w.cardId === card.id && w.lang === card.lang && w.variantKey === vk))).catch(() => {}); }, [vk]);

  const buy = async () => {
    if (!v || !cond) return; if (want === undefined) return setErr('Their price should be a number, like 12.50.');
    setBusy(true);
    try { await addCopies(st.user, [{ card, variantKey: v.key, variantLabel: v.label, condition: cond, qty: 1, unitCost: want, costCurrency: 'USD', quote: market }]); await st.reload(); onClose(); st.say(`${card.name} is in your binder.`); }
    catch (e: any) { setErr(e?.message ?? 'The card could not be saved. Try again.'); setBusy(false); }
  };
  const wish = async () => { if (!v) return; try { await addWish(st.user, { cardId: card.id, lang: card.lang, variantKey: v.key, variantLabel: v.label, target: null, currency: price?.currency ?? 'USD', name: card.name, setName: card.setName, num: card.num, official: card.official, setId: card.setId, serieId: card.serieId, price: market?.amount ?? null, priceCurrency: market?.currency ?? null }); setWished(true); } catch { setErr('The wishlist could not be saved. Try again.'); } };
  const visit = (source: CheckSource, url: string) => st.startCheck({ source, cardId: card.id, lang: card.lang, name: card.name, printings: options.map((o) => ({ key: o.key, label: o.label })), variantKey: vk, condition: cond, grader: '', grade: '' }, url);

  const waiting = !!st.justKey && !body && !err && !none;
  const hint = !vk ? 'Pick the printing first.' : !cond ? (browse ? (waiting ? 'Asking JustTCG…' : null) : 'Tap the condition the seller says it is.') : waiting ? 'Asking JustTCG…' : lost ? null
    : now && !now.ok ? (now.why === 'unclear' ? `JustTCG has more than one ${cond} price that could fit, so none is shown.` : now.why === 'old' ? `JustTCG has no current ${cond} price.${now.last ? ` The last one was ${money(now.last, 'USD')}.` : ''}` : `JustTCG has no ${cond} price for this printing.`) : null;
  const verdict = !vs ? null : vs.gap === 0 ? `Same as the ${name} price` : `${vs.pct}% of the ${name} price, ${money(Math.abs(vs.gap), 'USD')} ${vs.gap < 0 ? 'under' : 'over'}`;
  return <Sheet title={card.name} onClose={onClose} footer={browse ? <Btn kind="main" icon="add" label="Add to binder" onPress={() => { onClose(); st.setAdding({ ...card, picked: { key: vk, condition: cond } }); }} /> : <Btn kind="main" label={want ? `I bought it for ${money(want, 'USD')}` : 'I bought it'} disabled={!v || !cond} busy={busy} onPress={buy} />}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><CardImage card={card} width={50} /><View style={{ flex: 1 }}><T lines={1}>{card.setName}, {cardNo(card)}</T><Dim>{mine(st.items.filter((i) => i.cardId === card.id && i.lang === card.lang).reduce((n, i) => n + i.qty, 0))}</Dim></View></View>
    <Chips>{options.map((o) => <Chip key={o.key} label={o.label} on={o.key === vk} tone={vk ? undefined : C.warn} onPress={() => setKey(o.key)} />)}</Chips>
    <View style={{ flexDirection: 'row', gap: 6 }}>{CONDS.map((c) => { const f = found(c), on = c === cond; const text = !st.justKey || none ? null : f?.ok ? money(f.amount, 'USD') : waiting && vk ? '…' : '–';
      return <Pressable key={c} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${CONDITION_NAMES[c]}${f?.ok ? `, ${money(f.amount, 'USD')}` : ''}`} onPress={() => setCond(c)} style={({ pressed }) => [x.cond, on && foil, pressed && { opacity: 0.75 }]}>
        <Text maxFontSizeMultiplier={1.2} style={[x.code, on && { color: C.onAccent }]}>{c}</Text>{text ? <Text maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit style={[x.price, on && { color: C.onAccent }]}>{text}</Text> : null}</Pressable>; })}</View>
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
      <View style={{ flex: 1 }}><Dim>{exact ? CONDITION_NAMES[cond!] : vk ? 'Market, any condition' : 'Price'}</Dim><T style={{ fontSize: 34, lineHeight: 42, fontWeight: '800', color: price ? C.text : C.dim }}>{price ? money(price.amount, price.currency) : !vk ? '–' : !res ? '…' : 'No price'}</T>{exact && market && !browse ? <Dim>Market {money(market.amount, market.currency)}</Dim> : null}</View>
      {browse ? (exact && market ? <View style={{ alignItems: 'flex-end' }}><Dim>Market, any condition</Dim><T style={{ fontSize: 20, lineHeight: 27, fontWeight: '700' }}>{money(market.amount, market.currency)}</T><Dim>{SOURCE[market.source]}</Dim></View> : null) : <View style={{ width: 142 }}><Dim style={{ marginBottom: 6 }}>They're asking</Dim><View style={x.ask}><T style={{ color: C.dim, fontWeight: '700' }}>$</T><TextInput accessibilityLabel="They're asking" keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor="#A9A7BC" value={ask} onChangeText={(t) => { setAsk(t); setErr(null); }} style={x.input} /></View></View>}
    </View>
    {verdict ? <View accessibilityLiveRegion="polite" style={x.verdict}><T style={{ fontWeight: '700', color: vs!.gap <= 0 ? C.up : C.warn }}>{verdict}</T></View> : null}
    {hint ? <Dim>{hint}</Dim> : null}
    {err ? <Notice tone={C.down}>{err}</Notice> : null}{err && !body && st.justKey ? <Btn icon="refresh" label="Try again" onPress={() => { setErr(null); setTurn(turn + 1); }} /> : null}
    <View style={{ flexDirection: 'row', gap: 8 }}><Btn style={x.small} label={wished ? 'On wishlist' : 'Wishlist'} disabled={!v || wished} onPress={wish} /><Btn style={x.small} label="eBay sold" onPress={() => visit('ebay', ebaySoldUrl({ ...card, variantLabel: v?.label, conditionName: cond ? CONDITION_NAMES[cond] : undefined }))} /><Btn style={x.small} label="TCGplayer" disabled={!v} onPress={() => visit('tcgplayer', tcgplayerUrl(full, vk!, cond))} /></View>
    <Dim style={{ textAlign: 'center' }}>{!st.justKey ? 'Prices by condition need a JustTCG key, in Settings.' : none ? "JustTCG can't be asked about this card, because its listing isn't known." : lost ? `JustTCG has no single card that matches this name, number and set.${st.justLeft ? ` ${st.justLeft.day} lookups left today.` : ''}` : `${now?.ok && now.updated ? `JustTCG, updated ${niceDate(now.updated)}. ` : ''}${st.justLeft ? `${st.justLeft.day} lookups left today.` : ''}`}</Dim>
  </Sheet>;
}
const mine = (n: number) => (n ? `You own ${n}` : 'Not in your binder');

/** The cards looked up in the last day. */
export function LookedSheet({ onOpen, onClose }: { onOpen: (l: Looked) => void; onClose: () => void }) {
  const list = useLooked(); const [sure, setSure] = useState(false); const now = Date.now();
  return <Sheet title="Looked at" onClose={onClose} footer={list.length ? <Btn kind="danger" label="Clear the list" onPress={() => setSure(true)} /> : undefined}>
    <Dim>Stays here even if the app closes. Each card goes away 24 hours after you looked it up.</Dim>
    <View style={{ marginHorizontal: -16 }}>{list.map((l) => { const vs = compare(parseAmount(l.ask), l.price), h = hoursLeft(l, now);
      return <Row key={l.lang + l.id} label={`${l.name}, ${l.setName}`} onPress={() => onOpen(l)}><CardImage card={l} width={48} />
        <View style={{ flex: 1 }}><T lines={1} style={{ fontWeight: '700' }}>{l.name}</T><Dim lines={1}>{l.setName}, {cardNo(l)}</Dim><Dim lines={1}>{[l.variantLabel, l.condition].filter(Boolean).join(', ') || 'Printing not picked'}</Dim><Dim>Clears in {h} {h === 1 ? 'hour' : 'hours'}</Dim></View>
        <View style={{ alignItems: 'flex-end' }}><T style={{ fontWeight: '800', fontSize: 18 }}>{l.price ? money(l.price.amount, l.price.currency) : 'No price'}</T>{l.price && l.general ? <Dim>market</Dim> : null}{parseAmount(l.ask) ? <Dim>Asking {money(parseAmount(l.ask)!, 'USD')}</Dim> : null}{vs ? <Dim style={{ fontWeight: '700', color: vs.gap <= 0 ? C.up : C.warn }}>{vs.pct}%</Dim> : null}</View><Icon name="chevron-forward" size={18} color={C.dim} /></Row>; })}</View>
    {sure ? <Confirm title="Clear the list?" body="The cards you looked at will be forgotten. Your binder isn't affected." yes="Clear" danger onYes={() => { clearLooked(); onClose(); }} onClose={() => setSure(false)} /> : null}
  </Sheet>;
}
const x = StyleSheet.create({
  cond: { ...pill, flex: 1, minHeight: 60, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 3 }, code: { color: C.text, fontSize: 14, fontWeight: '600' }, price: { color: C.text, fontSize: 16, fontWeight: '800' },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 50, borderRadius: 18, paddingLeft: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', backgroundColor: 'rgba(6,5,12,0.42)' }, input: { flex: 1, color: C.text, fontSize: 18, fontWeight: '700', paddingVertical: 0, paddingRight: 10 },
  verdict: { backgroundColor: C.raised, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14 }, small: { flex: 1, paddingHorizontal: 6 },
});
