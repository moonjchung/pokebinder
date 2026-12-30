import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { CONDITIONS, CONDITION_NAMES, CURRENCIES, GRADERS, type CatalogCard, type Check, type Condition, type Lang, type Quote, type Variant } from '../core/types';
import { findVariant, GENERIC_VARIANTS } from '../core/variants';
import { bestQuote, isStale, quotesFor, type LiveCard } from '../core/prices';
import { money, parseAmount } from '../core/money';
import { addCopies, latestCheck } from '../db/binder';
import { search, type SearchResult } from '../db/catalog';
import { getLive, type LiveResult } from '../services/pricing';
import { useStore, type Adding } from '../store';
import { Btn, C, CardImage, Chip, Chips, Dim, Field, H, Icon, IconBtn, Notice, Row, Sheet, T } from './kit';

export const buzz = () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
export const cardNo = (c: { num: string; official: number | null }) => (c.official ? `${c.num}/${c.official}` : c.num);
export const SOURCE: Record<string, string> = { tcgplayer: 'TCGplayer', cardmarket: 'Cardmarket', manual: 'Your price', 'checked-tcgplayer': 'You found this on TCGplayer', 'checked-ebay': 'You found this on eBay sold', 'checked-justtcg': 'JustTCG' };
export const niceDate = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
export const openUrl = (url: string, fail: (m: string) => void) => Linking.openURL(url).catch(() => fail('No browser could open that link.'));

/** Live prices for one card, plus the printings to offer. */
export function useLive(lang: Lang, id: string) {
  const { user, catalog, client } = useStore();
  const [res, setRes] = useState<LiveResult | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => { let on = true; setRes(null); getLive(user, catalog, client, lang, id, n > 0).then((r) => on && setRes(r)).catch(() => on && setRes({ live: null, fetchedAt: null, state: 'offline' })); return () => { on = false; }; }, [user, catalog, client, lang, id, n]);
  return { res, again: () => setN((x) => x + 1) };
}
export const printingsOf = (card: CatalogCard, live?: LiveCard | null): Variant[] => (live?.variants.length ? live.variants : card.variants.length ? card.variants : GENERIC_VARIANTS);

/** Printing choices, with a way to pick one the catalog missed. */
export function PrintingChips({ options, value, onChange, warn }: { options: Variant[]; value: string | null; onChange: (key: string) => void; warn?: boolean }) {
  const [more, setMore] = useState(false);
  const rest = GENERIC_VARIANTS.filter((g) => !options.some((o) => o.key === g.key));
  const shown = more ? [...options, ...rest] : [...options, ...rest.filter((g) => g.key === value)];
  return <Chips>{shown.map((v) => <Chip key={v.key} label={v.label} on={v.key === value} tone={warn ? C.warn : undefined} onPress={() => onChange(v.key)} />)}{!more && rest.length ? <Chip label="Other" onPress={() => setMore(true)} /> : null}</Chips>;
}

export function QuoteText({ quote, state }: { quote: Quote | null; state?: LiveResult['state'] }) {
  if (!quote) return <Dim>{state === 'offline' ? 'Offline' : 'No price'}</Dim>;
  return <View style={{ alignItems: 'flex-end' }}><T style={{ fontWeight: '700' }}>{money(quote.amount, quote.currency)}</T><Dim style={{ fontSize: 12 }}>{SOURCE[quote.source]}{isStale(quote.updated) ? ', old' : ''}</Dim></View>;
}

export function CurrencyChips({ value, onChange }: { value: string; onChange: (c: string) => void }) { return <Chips>{CURRENCIES.map((c) => <Chip key={c} label={c} on={c === value} onPress={() => onChange(c)} />)}</Chips>; }
export function ConditionChips({ value, onChange }: { value: Condition | null; onChange: (c: Condition) => void }) {
  return <View style={{ gap: 6 }}><Chips>{CONDITIONS.map((c) => <Chip key={c} label={c} on={c === value} onPress={() => onChange(c)} />)}</Chips>{value ? <Dim>{CONDITION_NAMES[value]}</Dim> : null}</View>;
}
export function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (n: number) => void; min?: number }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.raised, borderRadius: 22 }}><IconBtn name="remove" label="One fewer" disabled={value <= min} onPress={() => onChange(value - 1)} /><T style={{ minWidth: 26, textAlign: 'center', fontWeight: '700' }}>{value}</T><IconBtn name="add" label="One more" onPress={() => onChange(value + 1)} /></View>;
}
export function GradePicker({ grader, grade, onChange }: { grader: string; grade: string; onChange: (grader: string, grade: string) => void }) {
  return <View style={{ gap: 12 }}><Dim>Grading company</Dim><Chips>{GRADERS.map((g) => <Chip key={g} label={g} on={g === grader} onPress={() => onChange(g, grade || '10')} />)}</Chips><Chips>{['10', '9.5', '9', '8.5', '8', '7', '6', '5', '4', '3', '2', '1'].map((g) => <Chip key={g} label={g} on={g === grade} onPress={() => onChange(grader || 'PSA', g)} />)}</Chips></View>;
}

/** The one place cards are added by hand. */
export function AddSheet() {
  const { adding, setAdding } = useStore();
  return adding ? <AddForm key={adding.lang + adding.id} card={adding} onClose={() => setAdding(null)} /> : null;
}
function AddForm({ card, onClose }: { card: Adding; onClose: () => void }) {
  const { user, settings, reload, say } = useStore();
  const { res } = useLive(card.lang, card.id);
  const options = printingsOf(card, res?.live);
  const [key, setKey] = useState<string | null>(card.picked?.key ?? (card.variants.length === 1 ? card.variants[0].key : null));
  const [cond, setCond] = useState<Condition>(card.picked?.condition ?? settings.condition);
  const [graded, setGraded] = useState(false);
  const [g, setG] = useState({ grader: 'PSA', grade: '10' });
  const [qty, setQty] = useState(1);
  const [paid, setPaid] = useState(''); const [price, setPrice] = useState('');
  const [cur, setCur] = useState(settings.prefer === 'cardmarket' ? 'EUR' : 'USD');
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const chosen = findVariant(options, key);
  // If prices reveal more printings than the catalog had, a choice made for the user is taken back
  const touched = useRef(!!card.picked?.key);
  useEffect(() => { if (!touched.current && res) setKey(options.length === 1 ? options[0].key : null); }, [res]);
  const quotes = chosen && res?.live ? quotesFor(chosen.key, res.live) : [];
  const quote = bestQuote(quotes, settings.prefer);

  // A price the user already looked up for this printing and condition is what the new card will use
  const [found, setFound] = useState<Check | null>(null);
  useEffect(() => { let on = true; setFound(null); if (key) latestCheck(user, { cardId: card.id, lang: card.lang, variantKey: key, condition: graded ? 'NM' : cond, grader: graded ? g.grader : '', grade: graded ? g.grade : '' }).then((c) => on && setFound(c)).catch(() => {}); return () => { on = false; }; }, [user, key, cond, graded, g.grader, g.grade]);

  const save = async () => {
    const cost = parseAmount(paid), manual = parseAmount(price);
    if (!chosen) return setErr('Choose which printing you have.');
    if (cost === undefined) return setErr('The price you paid should be a number, like 12.50.');
    if (manual === undefined || manual === 0) return setErr('Your own price should be a number above zero, or blank.');
    setBusy(true);
    try {
      await addCopies(user, [{ card, variantKey: chosen.key, variantLabel: chosen.label, condition: cond, grader: graded ? g.grader : '', grade: graded ? g.grade : '', qty, unitCost: cost, costCurrency: cur, quote, manual: manual ? { amount: manual, currency: cur } : null }]);
      buzz(); await reload(); say(`${card.name} added.`); onClose();
    } catch (e: any) { setErr(e?.message ?? 'The card could not be saved.'); setBusy(false); }
  };
  return (
    <Sheet title={`Add ${card.name}`} onClose={onClose} footer={<>{err ? <Notice tone={C.down}>{err}</Notice> : null}<Btn kind="main" label={qty > 1 ? `Add ${qty} cards` : 'Add to binder'} busy={busy} onPress={save} /></>}>
      <View style={{ flexDirection: 'row', gap: 14 }}><CardImage card={card} width={84} /><View style={{ flex: 1, gap: 3 }}><T style={{ fontWeight: '700' }}>{card.setName}</T><Dim>{cardNo(card)}{card.rarity ? `, ${card.rarity}` : ''}</Dim>
        {chosen ? found ? <><T style={{ color: C.up, fontWeight: '700' }}>{money(found.amount, found.currency)}</T><Dim>{SOURCE[`checked-${found.source}`]}, {niceDate(found.checkedAt)}</Dim></> : graded ? <Dim>Market prices are for raw cards. Enter your own price for a graded one.</Dim> : quote ? <T style={{ color: C.up, fontWeight: '700' }}>{money(quote.amount, quote.currency)} <Dim>{SOURCE[quote.source]}</Dim></T> : <Dim>{res ? 'No market price for this printing' : 'Getting price…'}</Dim> : null}</View></View>
      <View style={{ gap: 8 }}><Dim>Printing</Dim><PrintingChips options={options} value={key} onChange={(k) => { touched.current = true; setKey(k); setErr(null); }} /></View>
      <View style={{ gap: 8 }}><Chips><Chip label="Raw" on={!graded} onPress={() => setGraded(false)} /><Chip label="Graded" on={graded} onPress={() => setGraded(true)} /></Chips></View>
      {graded ? <GradePicker {...g} onChange={(grader, grade) => setG({ grader, grade })} /> : <ConditionChips value={cond} onChange={setCond} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><T>How many</T><Stepper value={qty} onChange={setQty} /></View>
      <View style={{ flexDirection: 'row', gap: 12 }}><Field style={{ flex: 1 }} label="Paid, each" placeholder="Optional" keyboardType="decimal-pad" value={paid} onChangeText={setPaid} /><Field style={{ flex: 1 }} label="Your own value" placeholder="Optional" keyboardType="decimal-pad" value={price} onChangeText={setPrice} /></View>
      {paid || price ? <CurrencyChips value={cur} onChange={setCur} /> : null}
    </Sheet>
  );
}

/** Search box and results, used on the Browse screen and when picking cards for a trade. */
export function useSearch(initialLang: Lang) {
  const { catalog } = useStore();
  const [q, setQ] = useState(''); const [lang, setLang] = useState<Lang>(initialLang);
  const [result, setResult] = useState<SearchResult | null>(null);
  useEffect(() => {
    if (q.trim().length < (lang === 'ja' ? 1 : 2) && !/^\d+$/.test(q.trim())) { setResult(null); return; }
    let on = true;
    const t = setTimeout(() => { search(catalog, q, lang).then((r) => on && setResult(r)).catch(() => on && setResult({ cards: [], warning: 'The search did not work. Try again.', more: false })); }, 160);
    return () => { on = false; clearTimeout(t); };
  }, [q, lang, catalog]);
  return { q, setQ, lang, setLang, result };
}
export function CardLine({ card, onPress, right }: { card: CatalogCard; onPress: () => void; right?: React.ReactNode }) {
  return <Row onPress={onPress} label={`${card.name}, ${card.setName}, ${cardNo(card)}`}><CardImage card={card} width={46} /><View style={{ flex: 1 }}><T style={{ fontWeight: '600' }} lines={1}>{card.name}{card.nameEn && card.lang === 'ja' ? ` · ${card.nameEn}` : ''}</T><Dim lines={1}>{card.setName}</Dim><Dim>{cardNo(card)}{card.rarity ? `, ${card.rarity}` : ''}</Dim></View>{right}</Row>;
}
export function PickCard({ title, onPick, onClose }: { title: string; onPick: (c: CatalogCard) => void; onClose: () => void }) {
  const { settings } = useStore(); const f = useSearch(settings.lang);
  return <Sheet title={title} onClose={onClose}>
    <Field label="Name or number" autoFocus placeholder="Charizard 223/197" value={f.q} onChangeText={f.setQ} autoCorrect={false} />
    <LangChips value={f.lang} onChange={f.setLang} />
    {f.result?.warning ? <Notice>{f.result.warning}</Notice> : null}
    <View style={{ marginHorizontal: -16 }}>{f.result?.cards.slice(0, 25).map((c) => <CardLine key={c.id} card={c} onPress={() => onPick(c)} />)}</View>
    {f.result && !f.result.cards.length ? <Dim>No cards match that.</Dim> : null}
  </Sheet>;
}
export const LangChips = ({ value, onChange }: { value: Lang; onChange: (l: Lang) => void }) => <Chips><Chip label="English" on={value === 'en'} onPress={() => onChange('en')} /><Chip label="Japanese" on={value === 'ja'} onPress={() => onChange('ja')} /></Chips>;
