import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { Lang } from '../core/types';
import { bestQuote, quotesFor } from '../core/prices';
import { calcOffer, money, parseAmount } from '../core/money';
import { getSetting, setSetting } from '../db/binder';
import { getLive } from '../services/pricing';
import { useStore } from '../store';
import { Btn, C, CardImage, Chip, ChipRow, Chips, Confirm, Dim, Field, H, IconBtn, Notice, Row, Sheet, T, Top } from '../ui/kit';
import { useBar } from '../ui/glass';
import { glass } from '../ui/theme';
import { cardNo, PickCard, printingsOf, Stepper } from '../ui/shared';

type Line = { id: number; lang: Lang; setId: string; serieId: string | null; num: string; name: string; sub: string; price: number | null; currency: string; qty: number; options?: { label: string; price: number | null; currency: string }[] };
type Deal = { mine: Line[]; theirs: Line[]; pctMine: number; pctTheirs: number };
const EMPTY: Deal = { mine: [], theirs: [], pctMine: 100, pctTheirs: 100 };

export function Trade() {
  const st = useStore(); const { room } = useBar(); const [d, setD] = useState<Deal>(EMPTY); const [loaded, setLoaded] = useState(false); const [pick, setPick] = useState<null | 'mine' | 'theirs' | 'binder'>(null); const [edit, setEdit] = useState<{ side: 'mine' | 'theirs'; line: Line } | null>(null); const [clear, setClear] = useState(false); const [q, setQ] = useState('');
  useEffect(() => { getSetting(st.user, 'trade').then((v) => { if (v) try { setD(JSON.parse(v)); } catch { /* start fresh */ } setLoaded(true); }); }, []);
  useEffect(() => { if (loaded) void setSetting(st.user, 'trade', JSON.stringify(d)); }, [d, loaded]);
  const put = (side: 'mine' | 'theirs', l: Line) => setD((x) => ({ ...x, [side]: [...x[side], l] }));
  const patch = (side: 'mine' | 'theirs', id: number, p: Partial<Line> | null) => setD((x) => ({ ...x, [side]: p ? x[side].map((l) => (l.id === id ? { ...l, ...p } : l)) : x[side].filter((l) => l.id !== id) }));
  const currencies = [...new Set([...d.mine, ...d.theirs].filter((l) => l.price !== null).map((l) => l.currency))];
  const sum = (ls: Line[], pct: number, c: string) => ls.filter((l) => l.currency === c && l.price !== null).reduce((n, l) => n + calcOffer(l.price! * l.qty, pct), 0);
  const blank = [...d.mine, ...d.theirs].filter((l) => l.price === null).length;
  const fromCatalog = async (side: 'mine' | 'theirs', c: any) => {
    setPick(null); const r = await getLive(st.user, st.catalog, st.client, c.lang, c.id).catch(() => null);
    const options = printingsOf(c, r?.live).map((v: any) => { const z = r?.live ? bestQuote(quotesFor(v.key, r.live), st.settings.prefer) : null; return { label: v.label, price: z?.amount ?? null, currency: z?.currency ?? 'USD' }; });
    const one = options.length === 1 ? options[0] : null;
    const line: Line = { id: Date.now(), lang: c.lang, setId: c.setId, serieId: c.serieId, num: c.num, name: c.name, sub: one ? one.label : 'Choose printing', price: one?.price ?? null, currency: one?.currency ?? 'USD', qty: 1, options };
    put(side, line); if (!one || one.price === null) setEdit({ side, line });
  };
  const side = (k: 'mine' | 'theirs', title: string, pct: 'pctMine' | 'pctTheirs') => <View style={{ marginBottom: 20 }}><H style={{ marginHorizontal: 16 }}>{title}</H>
    <View style={{ marginVertical: 10 }}><ChipRow>{[100, 95, 90, 85, 80, 75, 70, 60].map((n) => <Chip key={n} label={`${n}%`} on={d[pct] === n} onPress={() => setD({ ...d, [pct]: n })} />)}</ChipRow></View>
    {d[k].map((l) => <Row key={l.id} label={l.name} onPress={() => setEdit({ side: k, line: l })}><CardImage card={l} width={42} /><View style={{ flex: 1 }}><T lines={1}>{l.name}{l.qty > 1 ? ` ×${l.qty}` : ''}</T><Dim lines={1} style={l.price === null ? { color: C.warn } : undefined}>{l.sub}</Dim></View><T style={{ fontWeight: '700' }}>{l.price === null ? 'No price' : money(calcOffer(l.price * l.qty, d[pct]), l.currency)}</T><IconBtn name="close" label={`Take out ${l.name}`} onPress={() => patch(k, l.id, null)} /></Row>)}
    <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 8 }}>{k === 'mine' ? <Btn style={{ flex: 1 }} icon="albums-outline" label="My binder" onPress={() => setPick('binder')} /> : null}<Btn style={{ flex: 1 }} icon="search" label="Any card" onPress={() => setPick(k)} /></View></View>;
  const found = st.items.filter((i) => (i.name + ' ' + (i.nameEn ?? '') + ' ' + i.setName).toLowerCase().includes(q.toLowerCase())).slice(0, 40);
  const line = edit ? d[edit.side].find((l) => l.id === edit.line.id) ?? null : null;
  return <View style={{ flex: 1 }}><Top title="Trade calculator" onBack={st.pop} dock={d.mine.length || d.theirs.length ? [{ id: 'clear', icon: 'trash-outline', label: 'Clear trade', text: true, grow: true, onPress: () => setClear(true) }] : []} />
    <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>{side('mine', 'You give', 'pctMine')}{side('theirs', 'You get', 'pctTheirs')}<Dim style={{ paddingHorizontal: 16 }}>This works out the numbers only. Your binder doesn't change.</Dim></ScrollView>
    <View style={[glass, { marginHorizontal: 16, marginTop: 8, marginBottom: room - 6, borderRadius: 22, padding: 16, gap: 8 }]}>{!currencies.length ? <Dim>Add cards to both sides to compare them.</Dim> : currencies.map((c) => { const a = sum(d.mine, d.pctMine, c), b = sum(d.theirs, d.pctTheirs, c), diff = Math.round((b - a) * 100) / 100; return <View key={c}><Dim>You give {money(a, c)}, you get {money(b, c)}</Dim><H style={{ color: diff === 0 ? C.text : diff > 0 ? C.up : C.down }}>{diff === 0 ? 'Even trade' : diff > 0 ? `You're ahead by ${money(diff, c)}` : `You're short by ${money(-diff, c)}`}</H></View>; })}{blank ? <Dim style={{ color: C.warn }}>{blank} {blank === 1 ? 'card has' : 'cards have'} no price and {blank === 1 ? "isn't" : "aren't"} counted.</Dim> : null}{currencies.length > 1 ? <Dim>Prices are in different currencies, so they're compared separately.</Dim> : null}</View>
    {pick === 'mine' || pick === 'theirs' ? <PickCard title={pick === 'mine' ? 'Card you give' : 'Card you get'} onClose={() => setPick(null)} onPick={(c) => fromCatalog(pick, c)} /> : null}
    {pick === 'binder' ? <Sheet title="From your binder" onClose={() => setPick(null)}><Field label="Search" value={q} onChangeText={setQ} /><View style={{ marginHorizontal: -16 }}>{found.map((i) => <Row key={i.id} label={i.name} onPress={() => { setPick(null); put('mine', { id: Date.now(), lang: i.lang, setId: i.setId, serieId: i.serieId, num: i.num, name: i.name, sub: `${i.variantLabel}, ${i.grader ? `${i.grader} ${i.grade}` : i.condition}`, price: i.price, currency: i.currency ?? 'USD', qty: 1 }); }}><CardImage card={i} width={42} /><View style={{ flex: 1 }}><T lines={1}>{i.name}</T><Dim lines={1}>{i.setName}, {cardNo(i)}, {i.variantLabel}</Dim></View><T>{money(i.price, i.currency)}</T></Row>)}</View>{!found.length ? <Dim>No cards match.</Dim> : null}</Sheet> : null}
    {edit && line ? <LineSheet line={line} onSave={(p) => patch(edit.side, line.id, p)} onClose={() => setEdit(null)} /> : null}
    {clear ? <Confirm title="Clear this trade?" body="Both sides will be emptied. Your binder isn't affected." yes="Clear" danger onYes={() => setD(EMPTY)} onClose={() => setClear(false)} /> : null}</View>;
}
function LineSheet({ line, onSave, onClose }: { line: Line; onSave: (p: Partial<Line>) => void; onClose: () => void }) {
  const [v, setV] = useState(line.price === null ? '' : String(line.price)); const [bad, setBad] = useState(false); const [sub, setSub] = useState(line.sub); const [cur, setCur] = useState(line.currency); const [qty, setQty] = useState(line.qty);
  return <Sheet title={line.name} onClose={onClose} footer={<Btn kind="main" label="Done" onPress={() => { const n = parseAmount(v); if (n === undefined) return setBad(true); onSave({ price: n, sub, currency: cur, qty }); onClose(); }} />}>{line.options?.length ? <Chips>{line.options.map((o) => <Chip key={o.label} label={`${o.label}${o.price !== null ? `, ${money(o.price, o.currency)}` : ''}`} on={sub === o.label} onPress={() => { setSub(o.label); setCur(o.currency); setV(o.price === null ? '' : String(o.price)); }} />)}</Chips> : <Dim>{line.sub}</Dim>}<Field label={`Value of one card (${cur})`} keyboardType="decimal-pad" value={v} onChangeText={setV} hint={bad ? 'Enter a number, like 12.50.' : undefined} /><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><T>How many</T><Stepper value={qty} onChange={setQty} /></View></Sheet>;
}
