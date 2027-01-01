import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { CONDITION_NAMES, type CatalogCard, type CheckSource, type Condition, type Item, type Lot } from '../core/types';
import { isStale } from '../core/prices';
import { isGeneralPrice, money, parseAmount, signed } from '../core/money';
import { deleteLot, editItem, isChecked, removeItem, saveLot, setManualPrice, today } from '../db/binder';
import { getCard } from '../db/catalog';
import { returnToMarket } from '../services/pricing';
import { findVariant } from '../core/variants';
import { look as lookedAt } from '../ui/looked';
import { LookupSheet } from '../ui/lookup';
import { artist } from '../core/symbols';
import { ebaySoldUrl, tcgplayerUrl } from '../services/tcgdex';
import { useStore } from '../store';
import { InspectPicture } from '../ui/Inspect';
import { CheckHistory, fillFromMarket, JustSheet } from '../ui/checks';
import { PriceGraph } from '../ui/graph';
import { foil, FoilEdge, useBar, useGlow } from '../ui/glass';
import { showDock, tucks } from '../ui/dock';
import { glass, pill } from '../ui/theme';
import { Pager } from '../ui/pager';
import { reorder } from '../core/pager';
import { Btn, C, Chip, Chips, Confirm, Dim, Field, Icon, Notice, Panel, Round, Row, SetSymbol, Sheet, T, Top } from '../ui/kit';
import { cardNo, ConditionChips, CurrencyChips, GradePicker, niceDate, openUrl, PrintingChips, printingsOf, SOURCE, Stepper, useLive } from '../ui/shared';

/** A card in the binder. Opened from the binder, `ids` holds the cards in the order they were showing, to swipe through. */
export function ItemScreen({ id, ids }: { id: number; ids?: number[] }) {
  const st = useStore(); const { viewed } = st;
  // The order is fixed on opening, so a new price doesn't move a card somewhere else mid-swipe
  const [row, setRow] = useState(() => (ids?.includes(id) ? { ids, index: ids.indexOf(id), jump: 0 } : { ids: [id], index: 0, jump: 0 })); const [sure, setSure] = useState(false);
  const now = row.ids[row.index]; const i = st.items.find((x) => x.id === now); const many = row.ids.length > 1;
  useEffect(() => { if (ids) viewed.current = now; showDock(); }, [now]);
  useEffect(() => {
    const alive = new Set(st.items.map((x) => x.id)); if (row.ids.every((x) => alive.has(x))) return;
    const next = reorder(row.ids, row.index, alive); if (next) setRow({ ...next, jump: row.jump + 1 }); else st.pop();
  }, [st.items]);
  const swiped = useCallback((index: number) => setRow((r) => ({ ...r, index })), []);
  const step = (d: number) => setRow((r) => (r.ids[r.index + d] === undefined ? r : { ids: r.ids, index: r.index + d, jump: r.jump + 1 }));
  const combined = useCallback((became: number) => setRow((r) => { const n = reorder(r.ids, r.index, new Set([...r.ids, became]), became); return n ? { ...n, jump: r.jump + 1 } : r; }), []);
  const page = useCallback((x: number) => <ItemPage id={x} onCombined={combined} />, [combined]);
  useGlow(i);
  if (!i) return null;
  return <View style={{ flex: 1 }}><Top title={i.name} onBack={st.pop} sub={many ? <View accessible accessibilityRole="adjustable" accessibilityLabel={`Card ${row.index + 1} of ${row.ids.length}`} accessibilityActions={[{ name: 'increment', label: 'Next card' }, { name: 'decrement', label: 'Previous card' }]} onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}><Dim>{row.index + 1} of {row.ids.length}</Dim></View> : null}
    dock={[{ id: 'info', icon: 'information-circle-outline', label: 'Card details', text: true, grow: true, onPress: () => st.push({ name: 'card', lang: i.lang, id: i.cardId }) }, { id: 'remove', icon: 'trash-outline', tone: C.down, label: 'Remove from binder', onPress: () => setSure(true) }]} />
    <Pager ids={row.ids} index={row.index} jump={row.jump} onIndex={swiped} render={page} />
    {sure ? <Confirm title={`Remove ${i.name}?`} body={`${i.qty === 1 ? 'This card' : `All ${i.qty} copies`} will be removed, with purchase records and notes.`} yes="Remove" danger onClose={() => setSure(false)} onYes={async () => { await removeItem(st.user, i.id); await st.reload(); st.say(`${i.name} removed.`); }} /> : null}
  </View>;
}

const fact = { main: { fontSize: 19, lineHeight: 24, fontWeight: '700' }, dim: { fontSize: 17, lineHeight: 23, color: C.dim }, name: { fontSize: 17, lineHeight: 23, fontWeight: '500' } } as const;

const ItemPage = React.memo(function ItemPage({ id, onCombined }: { id: number; onCombined: (id: number) => void }) {
  const { width } = useWindowDimensions(); const { room } = useBar(); const st = useStore(); const i = st.items.find((x) => x.id === id); const lots = useMemo(() => st.lots.filter((l) => l.itemId === id).sort((a, b) => b.id - a.id), [st.lots, id]);
  const [open, setOpen] = useState<'price' | 'edit' | 'just' | 'all' | null>(null); const [lot, setLot] = useState<Lot | 'new' | null>(null); const [busy, setBusy] = useState(false);
  const [card, setCard] = useState<CatalogCard | null>(null);
  useEffect(() => { if (i) void getCard(st.catalog, i.lang, i.cardId).then(setCard).catch(() => {}); }, [i]);
  if (!i) return null;
  const known = lots.filter((l) => l.unitCost !== null && l.currency === i.currency); const cost = known.reduce((n, l) => n + l.unitCost! * l.qty, 0); const n = known.reduce((x, l) => x + l.qty, 0); const profit = i.price !== null && n ? i.price * n - cost : null;
  const market = async () => { setBusy(true); const r = await returnToMarket(st.user, st.catalog, st.client, i, st.settings.prefer).catch(() => 'offline' as const); await st.reload(); setBusy(false); st.say(r === 'done' ? 'Now using the market price.' : r === 'none' ? 'There is no market price for this printing, so your price stays.' : 'Could not reach the price service, so your price stays.'); };
  const printed = i.variantKey !== 'unknown'; const drawn = artist(card?.ill);
  const look = (source: CheckSource, url: string) => (printed ? st.startCheck({ source, cardId: i.cardId, lang: i.lang, name: i.name, printings: [{ key: i.variantKey, label: i.variantLabel }], variantKey: i.variantKey, condition: i.condition, grader: i.grader, grade: i.grade }, url) : openUrl(url, st.say));
  // The picture is the main thing here, so it takes a bit over two fifths of the screen
  const picture = Math.min(200, Math.round(width * 0.42)); const manual = i.priceBasis === 'manual';
  return <View style={{ flex: 1 }}>
    <ScrollView {...tucks} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: room, gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 16 }}><InspectPicture card={i} variantKey={i.variantKey} label={i.grader ? `${i.variantLabel}, ${i.grader} ${i.grade}` : i.variantLabel} width={picture} />
        <View style={{ flex: 1, gap: 10 }}>
          <View>{i.lang === 'ja' && i.nameEn ? <T style={fact.dim}>{i.nameEn}</T> : null}<T style={fact.main}>{i.setName}</T><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}><T style={fact.dim}>{cardNo(i)}</T><SetSymbol key={i.setId} serieId={i.serieId} setId={i.setId} name={i.setName} /></View></View>
          <View><T style={fact.main}>{i.variantLabel}</T><T style={fact.dim}>{i.grader ? `${i.grader} ${i.grade}` : CONDITION_NAMES[i.condition]}</T>{i.qty > 1 ? <T style={fact.dim}>{i.qty} copies</T> : null}{i.location ? <T style={fact.dim}>Kept in {i.location}</T> : null}</View>
          {drawn ? <View><Dim>Artist</Dim><T style={fact.name}>{drawn}</T></View> : null}
          <View style={{ marginTop: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8 }}><Btn style={{ flex: 1, paddingHorizontal: 6 }} icon={width >= 390 ? 'create-outline' : undefined} kind={i.needsReview ? 'main' : 'plain'} label="Edit card" onPress={() => setOpen('edit')} /><Round name="pricetag-outline" label="Prices for every condition" disabled={!card} onPress={() => { if (card) { lookedAt(card, true); setOpen('all'); } }} /></View></View></View>
      {i.needsReview ? <Notice>{i.reviewNote ?? 'Check which printing this is.'}</Notice> : null}
      {i.notes ? <T>{i.notes}</T> : null}

      <View style={[glass, { borderRadius: 22, padding: 16, gap: 12 }]}><FoilEdge />
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
          <View style={{ flex: 1 }}><T lines={1} style={{ fontSize: i.price !== null && i.price >= 10000 ? 28 : 34, lineHeight: 42, fontWeight: '800', color: i.price === null ? C.dim : C.text }}>{money(i.price, i.currency)}</T>{i.qty > 1 && i.price !== null ? <Dim>{money(i.price * i.qty, i.currency)} for {i.qty}</Dim> : null}{i.priceSource ? <Dim>{SOURCE[i.priceSource]}{i.priceUpdatedAt ? `${isChecked(i.priceSource) ? '\n' : ', '}${niceDate(i.priceUpdatedAt)}` : ''}</Dim> : null}{i.manualNote ? <Dim>{i.manualNote}</Dim> : null}</View>
          <Pressable accessibilityRole="button" accessibilityLabel={manual ? 'Change your price' : 'Enter your own price'} onPress={() => setOpen('price')} style={({ pressed }) => [{ minHeight: 44, justifyContent: 'center', borderRadius: 22, paddingHorizontal: 16 }, foil, pressed && { opacity: 0.75 }]}><T style={{ color: C.onAccent, fontWeight: '700' }}>{manual ? 'Change' : 'Your price'}</T></Pressable>
        </View>
        {i.priceMissing ? <Notice>No price was offered at the last check, so this is the last known one.</Notice> : i.priceBasis === 'market' && isStale(i.priceUpdatedAt) ? <Notice>The source hasn't updated this price in over a week.</Notice> : null}
        {isGeneralPrice(i) ? <Dim>This is the general market price, not a {CONDITION_NAMES[i.condition].toLowerCase()} price. Look one up below and save it.</Dim> : null}
        {i.grader && i.price === null ? <Dim>Market prices are for raw cards. Look up sold prices below and save one for this grade.</Dim> : null}
        {isChecked(i.priceSource) && i.priceUpdatedAt && Date.now() - Date.parse(i.priceUpdatedAt) > 30 * 86_400_000 ? <Notice>You looked this price up over 30 days ago.</Notice> : null}
        <Dim style={{ marginBottom: -4 }}>Look up a price</Dim>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <LookUp title="eBay" sub="Sold prices" label="See sold prices on eBay" onPress={() => look('ebay', ebaySoldUrl({ ...i, conditionName: CONDITION_NAMES[i.condition] }))} />
          {!i.grader ? <LookUp title="TCGplayer" sub="By condition" label="See prices on TCGplayer" disabled={!card} onPress={() => look('tcgplayer', tcgplayerUrl(card!, i.variantKey, i.condition))} /> : null}
        </View>
        {st.justKey && printed && !i.grader ? <Btn icon="pricetag-outline" label={`Get ${CONDITION_NAMES[i.condition]} price`} disabled={!card} onPress={() => setOpen('just')} /> : null}
        {printed ? null : <Dim>Set the printing with Edit card to save prices you find.</Dim>}
        {manual && !i.grader ? <Btn icon="refresh" label="Use the market price" busy={busy} onPress={market} /> : null}
        {i.manualUrl && /^https:\/\//.test(i.manualUrl) ? <Btn icon="link" label="Open your price source" onPress={() => openUrl(i.manualUrl!, st.say)} /> : null}
      </View>

      {printed ? <PriceGraph item={i} lots={lots} width={width - 32} /> : null}
      <Panel title="Purchases" action="Add" actionLabel="Add a purchase" onAction={() => setLot('new')}>
        {profit !== null ? <T style={{ paddingHorizontal: 16, paddingBottom: 8, color: profit >= 0 ? C.up : C.down }}>{signed(profit, i.currency!)} on {money(cost, i.currency)} spent</T> : null}
        {lots.map((l) => <Row key={l.id} label="Edit purchase" onPress={() => setLot(l)}><View style={{ flex: 1 }}><T>{l.unitCost === null ? 'Cost not recorded' : `${money(l.unitCost, l.currency)} each`}</T><Dim>{l.acquiredAt ? niceDate(l.acquiredAt) : 'No date'}</Dim></View><T style={{ fontWeight: '700' }}>×{l.qty}</T><Icon name="chevron-forward" size={18} color={C.dim} /></Row>)}
      </Panel>
      {printed ? <CheckHistory cardId={i.cardId} lang={i.lang} variantKey={i.variantKey} /> : null}
    </ScrollView>
    {open === 'price' ? <PriceSheet item={i} onClose={() => setOpen(null)} /> : null}{open === 'all' && card ? <LookupSheet browse card={card} start={{ key: printed ? i.variantKey : null, condition: i.grader ? null : i.condition }} onClose={() => setOpen(null)} /> : null}{open === 'just' && card ? <JustSheet item={i} card={card} onClose={() => setOpen(null)} /> : null}{open === 'edit' ? <EditSheet item={i} onCombined={onCombined} onClose={() => setOpen(null)} /> : null}{lot ? <LotSheet item={i} lot={lot === 'new' ? null : lot} only={lots.length === 1} onClose={() => setLot(null)} /> : null}
  </View>;
});

/** A block that opens a price site. */
const LookUp = ({ title, sub, label, disabled, onPress }: { title: string; sub: string; label: string; disabled?: boolean; onPress: () => void }) =>
  <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({ pressed }) => [pill, { flex: 1, minHeight: 80, borderRadius: 16, padding: 12, justifyContent: 'space-between' }, (pressed || disabled) && { opacity: 0.6 }]}><View style={{ alignItems: 'flex-end' }}><Icon name="open-outline" size={20} color={C.up} /></View><View><T style={{ fontWeight: '700' }}>{title}</T><Dim>{sub}</Dim></View></Pressable>;

function PriceSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const st = useStore(); const man = item.priceBasis === 'manual'; const [v, setV] = useState(man ? String(item.price) : ''); const [c, setC] = useState(item.currency ?? 'USD'); const [note, setNote] = useState(item.manualNote ?? ''); const [url, setUrl] = useState(item.manualUrl ?? ''); const [err, setErr] = useState<string | null>(null);
  return <Sheet title="Your price" onClose={onClose} footer={<>{err ? <Notice tone={C.down}>{err}</Notice> : null}<Btn kind="main" label="Save price" onPress={async () => { const n = parseAmount(v); if (!n) return setErr('Enter a number above zero.'); if (url.trim() && !/^https:\/\//.test(url.trim())) return setErr('The link should start with https://'); await setManualPrice(st.user, item.id, { amount: n, currency: c, note: note.trim() || null, url: url.trim() || null }); await st.reload(); onClose(); st.say('Price saved. Updates will leave it alone.'); }} /></>}>
    <Field label="Value of one card" keyboardType="decimal-pad" value={v} onChangeText={setV} autoFocus /><CurrencyChips value={c} onChange={setC} /><Field label="Where it came from" placeholder="eBay sold, card show" value={note} onChangeText={setNote} /><Field label="Link" placeholder="Optional" autoCapitalize="none" autoCorrect={false} value={url} onChangeText={setUrl} /></Sheet>;
}
function EditSheet({ item, onClose, onCombined }: { item: Item; onClose: () => void; onCombined: (id: number) => void }) {
  const st = useStore(); const [card, setCard] = useState<CatalogCard | null>(null); const [key, setKey] = useState(item.variantKey); const [cond, setCond] = useState<Condition>(item.condition); const [g, setG] = useState({ grader: item.grader, grade: item.grade }); const [loc, setLoc] = useState(item.location ?? ''); const [notes, setNotes] = useState(item.notes ?? ''); const [busy, setBusy] = useState(false);
  useEffect(() => { getCard(st.catalog, item.lang, item.cardId).then(setCard); }, []);
  const { res } = useLive(item.lang, item.cardId);
  const opts = card ? printingsOf(card, res?.live) : []; const known = !!findVariant(opts, item.variantKey);
  const save = async () => {
    setBusy(true);
    try {
      const v = findVariant(opts, key);
      const id = await editItem(st.user, item.id, { variantKey: key, variantLabel: v?.label ?? item.variantLabel, condition: cond, grader: g.grader, grade: g.grade, location: loc.trim() || null, notes: notes.trim() || null });
      if (id !== item.id) { st.say('Combined with the matching card already in your binder.'); onCombined(id); }
      await fillFromMarket(st, id).catch(() => {});
      await st.reload(); onClose(); if (id === item.id) st.say('Saved.');
    } catch { st.say('That change was not saved. Try again.'); setBusy(false); }
  };
  return <Sheet title="Edit card" onClose={onClose} footer={<Btn kind="main" label="Save" busy={busy} onPress={save} />}>
    <View style={{ gap: 8 }}><Dim>Printing</Dim><Chips>{!known && item.variantKey !== 'unknown' ? <Chip label={item.variantLabel} on={key === item.variantKey} onPress={() => setKey(item.variantKey)} /> : null}</Chips><PrintingChips options={opts} value={key} onChange={setKey} /></View>
    <Chips><Chip label="Raw" on={!g.grader} onPress={() => setG({ grader: '', grade: '' })} /><Chip label="Graded" on={!!g.grader} onPress={() => setG({ grader: g.grader || 'PSA', grade: g.grade || '10' })} /></Chips>
    {g.grader ? <GradePicker {...g} onChange={(grader, grade) => setG({ grader, grade })} /> : <ConditionChips value={cond} onChange={setCond} />}
    <Field label="Where you keep it" placeholder="Red binder, page 3" value={loc} onChangeText={setLoc} /><Field label="Notes" placeholder="Optional" value={notes} onChangeText={setNotes} /></Sheet>;
}
function LotSheet({ item, lot, only, onClose }: { item: Item; lot: Lot | null; only: boolean; onClose: () => void }) {
  const st = useStore(); const [qty, setQty] = useState(lot?.qty ?? 1); const [cost, setCost] = useState(lot?.unitCost != null ? String(+lot.unitCost.toFixed(2)) : ''); const [c, setC] = useState(lot?.currency ?? item.currency ?? 'USD'); const [d, setD] = useState(lot ? lot.acquiredAt ?? '' : today()); const [err, setErr] = useState<string | null>(null); const [del, setDel] = useState(false);
  const save = async () => { const n = parseAmount(cost); if (n === undefined) return setErr('The price should be a number, like 12.50.'); if (d && (!/^\d{4}-\d\d-\d\d$/.test(d) || Number.isNaN(Date.parse(d)))) return setErr('Write the date like 2026-12-27.'); await saveLot(st.user, item.id, { id: lot?.id, qty, unitCost: n, currency: c, acquiredAt: d || null }); await st.reload(); onClose(); };
  return <Sheet title={lot ? 'Edit purchase' : 'Add a purchase'} onClose={onClose} footer={<>{err ? <Notice tone={C.down}>{err}</Notice> : null}<Btn kind="main" label="Save" onPress={save} />{lot && !only ? <Btn kind="danger" label="Delete this purchase" onPress={() => setDel(true)} /> : null}</>}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><T>How many</T><Stepper value={qty} onChange={setQty} /></View><Field label="Paid, each" placeholder="Optional" keyboardType="decimal-pad" value={cost} onChangeText={setCost} /><CurrencyChips value={c} onChange={setC} /><Field label="Date" placeholder="2026-12-27" value={d} onChangeText={setD} />
    {del ? <Confirm title="Delete this purchase?" body={`${lot!.qty} ${lot!.qty === 1 ? 'copy' : 'copies'} will leave your binder.`} yes="Delete" danger onClose={() => setDel(false)} onYes={async () => { await deleteLot(st.user, item.id, lot!.id); await st.reload(); onClose(); }} /> : null}</Sheet>;
}
