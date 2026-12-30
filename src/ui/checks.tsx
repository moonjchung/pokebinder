import React, { useCallback, useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { CONDITION_NAMES, type CatalogCard, type Check, type CheckKey, type CheckSource, type Condition, type Item, type Lang } from '../core/types';
import { money, parseAmount } from '../core/money';
import { deleteCheck, editCheck, isChecked, listChecks, saveCheck } from '../db/binder';
import { bestQuote, quotesFor } from '../core/prices';
import { getLive, returnToMarket } from '../services/pricing';
import { conditionPrice, type Found } from '../services/justtcg';
import { useStore, type PendingCheck } from '../store';
import { Btn, C, Chip, Chips, Confirm, Dim, Field, Icon, Notice, Panel, Row, Sheet, T } from './kit';
import { ConditionChips, CurrencyChips, niceDate } from './shared';

export const SITE: Record<CheckSource, string> = { tcgplayer: 'TCGplayer', ebay: 'eBay sold', justtcg: 'JustTCG' };
const sameKey = (i: Item, k: CheckKey) => i.cardId === k.cardId && i.lang === k.lang && i.variantKey === k.variantKey && i.condition === k.condition && i.grader === k.grader && i.grade === k.grade;

/** Shown when the user comes back from TCGplayer or eBay. Skipping it changes nothing. */
export function CheckSheet() {
  const { checking, endCheck } = useStore();
  return checking ? <CheckForm key={checking.at} p={checking} onClose={endCheck} /> : null;
}
function CheckForm({ p, onClose }: { p: PendingCheck; onClose: () => void }) {
  const st = useStore(); const graded = !!p.grader;
  const [printing, setPrinting] = useState(p.variantKey); const [cond, setCond] = useState<Condition | null>(graded ? 'NM' : p.condition);
  const [v, setV] = useState(''); const [cur, setCur] = useState('USD'); const [use, setUse] = useState(true); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const label = p.printings.find((x) => x.key === printing)?.label;
  const key: CheckKey | null = printing && cond ? { cardId: p.cardId, lang: p.lang, variantKey: printing, condition: cond, grader: p.grader, grade: p.grade } : null;
  const mine = key ? st.items.find((i) => sameKey(i, key)) : undefined;
  const save = async () => {
    const n = parseAmount(v);
    if (!printing) return setErr('Choose the printing you looked up.');
    if (!key) return setErr('Choose the condition you looked up.');
    if (!n) return setErr('Enter the price you found, or tap Skip.');
    setBusy(true);
    try { const applied = await saveCheck(st.user, key, { source: p.source, amount: n, currency: cur, use }); await st.reload(); onClose(); st.say(applied ? 'Price saved. Your card now uses it.' : 'Price saved to the history.'); }
    catch (e: any) { setErr(e?.message ?? 'The price could not be saved.'); setBusy(false); }
  };
  return <Sheet title="Did you find a price?" onClose={onClose} footer={<>{err ? <Notice tone={C.down}>{err}</Notice> : null}<Btn kind="main" label="Save price" busy={busy} onPress={save} /><Btn label="Skip" onPress={onClose} /></>}>
    <View><T style={{ fontWeight: '700' }}>{p.name}</T><Dim>{[p.printings.length === 1 ? label : null, graded ? `${p.grader} ${p.grade}` : null, `from ${SITE[p.source]}`].filter(Boolean).join(', ')}</Dim></View>
    {p.printings.length > 1 ? <View style={{ gap: 8 }}><Dim>Which printing?</Dim><Chips>{p.printings.map((x) => <Chip key={x.key} label={x.label} on={x.key === printing} onPress={() => { setPrinting(x.key); setErr(null); }} />)}</Chips></View> : null}
    {graded ? null : <View style={{ gap: 8 }}><Dim>Which condition?</Dim><ConditionChips value={cond} onChange={(c) => { setCond(c); setErr(null); }} /></View>}
    <Field label={`Price for one card (${cur})`} keyboardType="decimal-pad" placeholder="0.00" value={v} onChangeText={(x) => { setV(x); setErr(null); }} />
    {p.source === 'ebay' ? <CurrencyChips value={cur} onChange={setCur} /> : null}
    {mine ? <View style={{ gap: 8 }}><Dim>{mine.price === null ? 'Your card has no price yet.' : `Your card is at ${money(mine.price, mine.currency)} now${mine.priceBasis === 'manual' && !isChecked(mine.priceSource) ? ', a price you entered' : ''}.`}</Dim><Chips><Chip label="Use this price" on={use} onPress={() => setUse(true)} /><Chip label="Only keep a record" on={!use} onPress={() => setUse(false)} /></Chips></View>
      : key ? <Dim>{graded ? 'You have no copy in this grade' : `You have no ${CONDITION_NAMES[key.condition]} copy`} in your binder, so no card's value changes. A copy you add later will use this price.</Dim> : null}
  </Sheet>;
}

/** Looks one card up on JustTCG and shows the price first. Nothing changes until the user takes it. */
export function JustSheet({ item, card, onClose }: { item: Item; card: CatalogCard; onClose: () => void }) {
  const st = useStore(); const [found, setFound] = useState<Found | null>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const cond = CONDITION_NAMES[item.condition];
  useEffect(() => { let on = true; conditionPrice(st.justKey!, card, item.variantKey, item.condition).then((f) => { if (on) setFound(f); st.setJustLeft(f.left); }).catch((e) => { if (on) setErr(e?.message ?? 'The price could not be loaded.'); }); return () => { on = false; }; }, []);
  const take = async () => {
    if (!found?.ok) return; setBusy(true);
    try { await saveCheck(st.user, { cardId: item.cardId, lang: item.lang, variantKey: item.variantKey, condition: item.condition, grader: '', grade: '' }, { source: 'justtcg', amount: found.amount, currency: 'USD', use: true }); await st.reload(); onClose(); st.say('Price saved. Your card now uses it.'); }
    catch { setErr('The price could not be saved. Try again.'); setBusy(false); }
  };
  const typed = item.priceBasis === 'manual' && !isChecked(item.priceSource);
  return <Sheet title={`${cond} price`} onClose={onClose} footer={<>{found?.ok ? <Btn kind="main" label="Use this price" busy={busy} onPress={take} /> : null}<Btn label={found?.ok ? 'Keep what I have' : 'Close'} onPress={onClose} /></>}>
    <View><T style={{ fontWeight: '700' }}>{item.name}</T><Dim>{item.variantLabel}, {cond}</Dim></View>
    {err ? <Notice tone={C.down}>{err}</Notice> : !found ? <Dim>Asking JustTCG…</Dim> : found.ok ? <><T style={{ fontSize: 34, lineHeight: 42, fontWeight: '800' }}>{money(found.amount, 'USD')}</T><Dim>JustTCG{found.updated ? `, updated ${niceDate(found.updated)}` : ''}</Dim></>
      : <Notice>{found.why === 'unclear' ? 'JustTCG has more than one price that could be this printing, so the app won\'t guess. Look it up on TCGplayer instead.' : found.why === 'old' ? `JustTCG has no current price for this condition.${found.last ? ` The last one it saw was ${money(found.last, 'USD')}.` : ''}` : 'JustTCG has no price for this printing and condition.'}</Notice>}
    {found?.ok && item.price !== null ? <Dim>{typed ? `You typed in ${money(item.price, item.currency)} yourself. Using this price replaces it.` : `Your card is at ${money(item.price, item.currency)} now.`}</Dim> : null}
    {found?.left ? <Dim>{found.left.day} lookups left today, {found.left.month} this month.</Dim> : null}
  </Sheet>;
}

/** Every price the user has looked up for one printing, newest first. */
export function CheckHistory({ cardId, lang, variantKey, style }: { cardId: string; lang: Lang; variantKey: string; style?: StyleProp<ViewStyle> }) {
  const st = useStore(); const [list, setList] = useState<Check[]>([]); const [all, setAll] = useState(false); const [edit, setEdit] = useState<Check | null>(null);
  const load = useCallback(() => { listChecks(st.user, cardId, lang, variantKey).then(setList).catch(() => {}); }, [st.user, cardId, lang, variantKey]);
  useEffect(load, [load, st.items, st.checking]);
  if (!list.length) return null;
  return <Panel title="Prices you found" style={style}>
    {(all ? list : list.slice(0, 5)).map((c) => <Row key={c.id} label={`${c.grader ? `${c.grader} ${c.grade}` : CONDITION_NAMES[c.condition]}, ${money(c.amount, c.currency)}, edit`} onPress={() => setEdit(c)}><View style={{ flex: 1 }}><T>{c.grader ? `${c.grader} ${c.grade}` : CONDITION_NAMES[c.condition]}</T><Dim>{SITE[c.source]}, {niceDate(c.checkedAt)}{c.used ? '' : ', record only'}</Dim></View><T style={{ fontWeight: '700' }}>{money(c.amount, c.currency)}</T><Icon name="chevron-forward" size={18} color={C.dim} /></Row>)}
    {!all && list.length > 5 ? <Btn style={{ marginHorizontal: 16 }} label={`Show all ${list.length}`} onPress={() => setAll(true)} /> : null}
    {edit ? <EditCheck c={edit} onClose={() => setEdit(null)} onDone={load} /> : null}</Panel>;
}
function EditCheck({ c, onClose, onDone }: { c: Check; onClose: () => void; onDone: () => void }) {
  const st = useStore(); const [v, setV] = useState(String(c.amount)); const [cur, setCur] = useState(c.currency); const [cond, setCond] = useState<Condition>(c.condition); const [err, setErr] = useState<string | null>(null); const [del, setDel] = useState(false);
  const finish = async (m: string) => {
    // If that was the only record behind a card's value, the market price takes over again
    const i = c.grader ? null : await st.user.getFirstAsync<{ id: number }>('SELECT id FROM items WHERE cardId=? AND lang=? AND variantKey=? AND condition=? AND grader=\'\' AND price IS NULL', [c.cardId, c.lang, c.variantKey, c.condition]);
    if (i) await returnToMarket(st.user, st.catalog, st.client, { id: i.id, lang: c.lang, cardId: c.cardId, variantKey: c.variantKey }, st.settings.prefer).catch(() => {});
    await st.reload(); onDone(); onClose(); st.say(m);
  };
  return <Sheet title="Edit price record" onClose={onClose} footer={<>{err ? <Notice tone={C.down}>{err}</Notice> : null}<Btn kind="main" label="Save" onPress={async () => { const n = parseAmount(v); if (!n) return setErr('Enter a number above zero.'); try { await editCheck(st.user, c.id, { amount: n, currency: cur, condition: cond }); await finish('Saved.'); } catch { setErr('That change was not saved. Try again.'); } }} /><Btn kind="danger" label="Delete this record" onPress={() => setDel(true)} /></>}>
    <Dim>{SITE[c.source]}, {niceDate(c.checkedAt)}</Dim>{c.grader ? <T>{c.grader} {c.grade}</T> : <ConditionChips value={cond} onChange={setCond} />}
    <Field label="Price for one card" keyboardType="decimal-pad" value={v} onChangeText={setV} /><CurrencyChips value={cur} onChange={setCur} />
    {del ? <Confirm title="Delete this record?" body="If your card's value came from it, the card goes back to the record before, or to the market price." yes="Delete" danger onClose={() => setDel(false)} onYes={async () => { try { await deleteCheck(st.user, c.id); await finish('Record deleted.'); } catch { setErr('The record was not deleted. Try again.'); } }} /> : null}</Sheet>;
}

/** After an edit leaves a raw card with no price, looks for the market price of its new printing. */
export async function fillFromMarket(st: ReturnType<typeof useStore>, id: number) {
  const i = await st.user.getFirstAsync<Item>('SELECT * FROM items WHERE id=?', [id]);
  if (!i || i.grader || i.price !== null) return;
  const r = await getLive(st.user, st.catalog, st.client, i.lang, i.cardId); const q = r.live ? bestQuote(quotesFor(i.variantKey, r.live), st.settings.prefer) : null;
  if (q) await st.user.runAsync(`UPDATE items SET price=?, currency=?, priceBasis='market', priceSource=?, priceUpdatedAt=?, priceCheckedAt=?, priceMissing=0 WHERE id=? AND priceBasis IS NULL`, [q.amount, q.currency, q.source, q.updated, new Date().toISOString(), id]);
}
