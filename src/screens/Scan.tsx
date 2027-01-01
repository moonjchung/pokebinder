import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, AppState, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Asset } from 'expo-asset';
import { useCameraPermissions } from 'expo-camera';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { CardCamera, type OcrLine, type PictureHit } from '../../modules/card-ocr';
import type { CatalogCard, Condition } from '../core/types';
import { Decider, SURE, type Decision } from '../core/decide';
import { addScan, addVersion, takeBack, type ScanMode } from '../core/tray';
import { Careful, hasPicture, judge, offers, type Unpictured } from '../core/careful';
import { readClues } from '../core/match';
import { findVariant } from '../core/variants';
import { bestQuote, quotesFor } from '../core/prices';
import { calcOffer, money, parseAmount } from '../core/money';
import { addCopies } from '../db/binder';
import { getCard, identify, unpictured } from '../db/catalog';
import { getLive, type LiveResult } from '../services/pricing';
import { useStore } from '../store';
import { Btn, C, CardImage, Chip, ChipRow, Chips, Confirm, Dim, Empty, Field, FlagSwap, H, Icon, IconBtn, Notice, Row, Sheet, T, Top } from '../ui/kit';
import type { Looked } from '../core/looked';
import { Slides } from '../ui/dock';
import { look, sweep, useLooked } from '../ui/looked';
import { LookedSheet, LookupSheet } from '../ui/lookup';
import { useBar } from '../ui/glass';
import { buzz, CardLine, cardNo, ConditionChips, CurrencyChips, PickCard, PrintingChips, printingsOf, Stepper } from '../ui/shared';

type Entry = { id: number; card: CatalogCard; live: LiveResult | null; key: string | null; auto: boolean; condition: Condition; qty: number };
const HINT = 'Point the camera at a card';
let nextId = 1;
/** Lives as long as the app is open. A start is Singles again, so Bulk can't be left on by accident. Lookup adds nothing, so it is kept: an app that closes at a card show opens ready for the next card. */
type Mode = ScanMode | 'lookup';
let lastMode: Mode | null = null;
const BULK_GONE = 1000, SINGLES_GONE = 500;
const onlyPrinting = (card: CatalogCard, r: LiveResult) => { const o = printingsOf(card, r.live); return o.length === 1 ? o[0].key : null; };
/** Kept outside the screen so switching tabs cannot lose a stack of scanned cards. */
let tray: Entry[] = [];
const watchers = new Set<() => void>();
const sameCard = (a: CatalogCard, b: CatalogCard) => a.id === b.id && a.lang === b.lang;
const setTray = (f: (l: Entry[]) => Entry[]) => { tray = f(tray); watchers.forEach((w) => w()); };
const useTray = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => tray);

export function Scan() {
  const st = useStore(); const [perm, ask] = useCameraPermissions();
  const [ready, setReady] = useState(false); const [prints, setPrints] = useState<string | null>(null); const [problem, setProblem] = useState<string | null>(null);
  const [auto, setAuto] = useState(true); const [torch, setTorch] = useState(false); const [lang, setLang] = useState(st.settings.lang);
  const list = useTray(); const [status, setStatus] = useState(HINT);
  const [choices, setChoices] = useState<CatalogCard[] | null>(null); const [review, setReview] = useState(false); const [manual, setManual] = useState(false); const [active, setActive] = useState(true);
  const decider = useRef(new Decider()).current; const careful = useRef(new Careful()).current; const ja = lang === 'ja'; const bare = useRef<Unpictured | null>(null); const hits = useRef<{ list: PictureHit[]; at: number }>({ list: [], at: 0 }); const lines = useRef<{ list: OcrLine[]; at: number }>({ list: [], at: 0 });
  const seen = useRef<{ last: string | null; added: string | null }>({ last: null, added: null }); const cards = useRef(new Map<string, CatalogCard>()); const open = useRef(false);
  useEffect(() => { const s = AppState.addEventListener('change', (x) => setActive(x === 'active')); return () => s.remove(); }, []);
  useEffect(() => { Asset.fromModule(require('../../assets/fingerprints.bin')).downloadAsync().then((f) => setPrints(f.localUri ?? f.uri)).catch(() => setProblem('The card pictures could not be loaded. Cards will be read by their text.')); }, []);

  // Scan feedback: a white flash, a shutter sound, and the card itself with a check mark
  const player = useAudioPlayer(require('../../assets/scanned.wav'));
  const flash = useRef(new Animated.Value(0)).current; const pop = useRef(new Animated.Value(0)).current;
  const [last, setLast] = useState<{ card: CatalogCard; entry: number; qty: number } | null>(null);
  // A card that was seen again, or a short message
  const [repeat, setRepeat] = useState<CatalogCard | string | null>(null); const [mark, setMark] = useState(''); const marks = useRef(0);
  const [mode, setMode] = useState<Mode>(lastMode ?? (st.settings.lookup ? 'lookup' : 'singles')); const looked = useLooked(); const [looking, setLooking] = useState<{ card: CatalogCard; from: Looked | null } | null>(null); const [history, setHistory] = useState(false); useEffect(sweep, []); useEffect(() => { decider.gone = careful.gone = mode === 'bulk' ? BULK_GONE : SINGLES_GONE; }, [mode, decider, careful]);
  useEffect(() => { if (ja && !bare.current) void unpictured(st.catalog).then((u) => { bare.current = u; }).catch(() => {}); }, [ja, st.catalog]);
  useEffect(() => { if (!repeat) return; const t = setTimeout(() => setRepeat(null), 2600); return () => clearTimeout(t); }, [repeat, mark]);
  useEffect(() => { void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {}); }, []);
  /** Turns the outline mint. The count makes a second copy of the same card count as new. */
  const settle = useCallback((card: CatalogCard) => setMark(`${++marks.current}:${card.id}`), []);
  const hide = useCallback(() => { pop.stopAnimation(); pop.setValue(0); setLast(null); }, [pop]);
  const cue = useCallback((card: CatalogCard, entry: number, qty: number) => {
    buzz(); setRepeat(null); setLast({ card, entry, qty }); settle(card);
    flash.stopAnimation(); pop.stopAnimation(); flash.setValue(0.9); pop.setValue(0);
    Animated.timing(flash, { toValue: 0, duration: 380, useNativeDriver: true }).start();
    Animated.sequence([Animated.timing(pop, { toValue: 1, duration: 140, useNativeDriver: true }), Animated.delay(mode === 'bulk' ? 6000 : 1700), Animated.timing(pop, { toValue: 0, duration: 260, useNativeDriver: true })]).start(({ finished }) => { if (finished) setLast(null); });
    if (st.settings.sound) void player.seekTo(0).then(() => player.play()).catch(() => {});
  }, [flash, pop, player, st.settings.sound, settle, mode]);

  const queue = useCallback((card: CatalogCard) => {
    if (mode === 'lookup') {
      buzz(); settle(card); hide(); setRepeat(null); setStatus(HINT); flash.stopAnimation(); flash.setValue(0.9); Animated.timing(flash, { toValue: 0, duration: 380, useNativeDriver: true }).start(); if (st.settings.sound) void player.seekTo(0).then(() => player.play()).catch(() => {});
      look(card); setLooking({ card, from: null }); return;
    }
    const { list: next, did, entry } = addScan<Entry>(tray, card, mode, () => ({ id: nextId++, card, live: null, key: card.variants.length === 1 ? card.variants[0].key : null, auto: true, condition: st.settings.condition, qty: 1 }));
    // Quiet on purpose: the flash, sound and buzz always mean that a card was added
    if (did === 'repeat') { hide(); settle(card); setRepeat(card); setStatus(HINT); return; }
    setTray(() => next); cue(card, entry.id, entry.qty);
    setStatus(`Added ${card.name}, ${cardNo(card)}`);
    if (did === 'more') return;
    void getLive(st.user, st.catalog, st.client, card.lang, card.id).catch(() => ({ live: null, fetchedAt: null, state: 'offline' as const })).then((live) => setTray((l) => l.map((e) => (sameCard(e.card, card) ? { ...e, live, key: e.auto ? onlyPrinting(e.card, live) : e.key } : e))));
  }, [cue, hide, settle, mode, flash, player, st.user, st.catalog, st.client, st.settings.condition, st.settings.sound]);
  const undo = () => { if (!last) return; setTray((l) => takeBack(l, last.entry)); setRepeat(`Took back ${last.card.name}${last.qty > 1 ? `, ${last.qty - 1} left` : ''}`); setStatus(HINT); hide(); };
  const pickMode = (m: Mode) => { lastMode = m; setMode(m); if (st.settings.lookup !== (m === 'lookup')) st.set('lookup', m === 'lookup'); hide(); setRepeat(m === 'lookup' ? 'Lookup: shows prices, adds nothing' : m === 'bulk' ? 'Bulk: repeats are counted' : 'Singles: each card counts once'); };
  const reopen = async (l: Looked) => { const c = await getCard(st.catalog, l.lang, l.id).catch(() => null); if (c) { setHistory(false); setLooking({ card: c, from: l }); } };
  const swapLang = () => { const l = lang === 'ja' ? 'en' : 'ja'; setLang(l); st.set('lang', l); seen.current = { last: null, added: null }; decider.reset(); careful.reset(); hits.current.list = []; lines.current.list = []; setRepeat(l === 'ja' ? 'Scanning Japanese cards' : 'Scanning English cards'); };

  const card = useCallback(async (id: string) => { const k = lang + id; const c = cards.current.get(k) ?? (await getCard(st.catalog, lang, id)); if (c) cards.current.set(k, c); return c; }, [lang, st.catalog]);
  const askWhich = useCallback(async (ids: string[]) => { if (open.current) return; open.current = true; const l = (await Promise.all(ids.map(card))).filter((c): c is CatalogCard => !!c); if (l.length) setChoices(l); else open.current = false; }, [card]);
  /** For Japanese cards: what the text says goes above what the picture looks like. */
  const offer = useCallback(async (near: string[]) => { const fresh = Date.now() - lines.current.at < 4000, clues = fresh ? readClues(lines.current.list) : null; return offers(clues && (await identify(st.catalog, clues, 'ja')), clues, near); }, [st.catalog]);
  const act = useCallback(async (d: Decision) => {
    if (d.do === 'ask' && ja) { if (!open.current) await askWhich(await offer(d.ids)); return; }
    if (d.do === 'add') { const c = await card(d.id); if (c) { queue(c); seen.current = { last: c.id, added: c.id }; } }
    else if (d.do === 'ask') await askWhich(d.ids);
  }, [card, queue, askWhich, ja, offer]);

  const paused = !!choices || review || manual || !!looking || history || !active;
  const live = auto && !paused;
  useEffect(() => { open.current = !!choices; }, [choices]);

  const onPictures = useCallback((l: PictureHit[], shape: boolean) => {
    const now = Date.now(); hits.current = { list: l, at: now };
    if (!live) return;
    if (ja) {
      if (l[0]) void card(l[0].id); // so its name is at hand for the next frame
      const d = careful.picture(l, now, shape, (id) => { const c = cards.current.get(`ja${id}`); return !!c && !!bare.current && !bare.current.twin(c); });
      if (d.do !== 'wait') void act(d); else { const t = careful.trying(now); setStatus(t > 1100 ? 'Hold closer, so the number at the bottom is sharp' : t > 250 ? 'Reading the name and number' : HINT); }
      return;
    }
    const d = decider.picture(l, now);
    if (d.do === 'wait') { if (d.id) void card(d.id).then((c) => c && setStatus(decider.waitingOn().length ? `${c.name}. Reading the number to tell its versions apart` : c.name)); else if (!l.length) setStatus(HINT); } else void act(d);
  }, [live, decider, careful, ja, act, card]);

  const onLines = useCallback(async (l: OcrLine[]) => {
    const now = Date.now(); lines.current = { list: l, at: now };
    if (!live) return;
    if (ja) {
      const c = readClues(l); if (!c.names.length && !c.numbers.length) return;
      const res = await identify(st.catalog, c, 'ja'); const near = (await Promise.all(careful.waitingOn().map(card))).filter((x): x is CatalogCard => !!x);
      if (!open.current) await act(careful.text(judge(res, c, near, res.pool, (x) => bare.current?.twin(x) ?? true), now, offers(res, c, []).length > 0)); return;
    }
    const tie = decider.waitingOn(); const clues = readClues(l);
    if (tie.length) { const pool = (await Promise.all(tie.map(card))).filter((c): c is CatalogCard => !!c); await act(decider.text(clues, pool, now)); return; }
    if (hits.current.list[0]?.d <= SURE) return; // the picture is enough
    // No stored picture fits, so go by name and number. Two reads must agree.
    if (l.length < 3) { seen.current = { last: null, added: null }; return; }
    const res = await identify(st.catalog, clues, lang); const top = res.matches[0]?.card;
    if (!res.confident || !top) { seen.current.last = null; return; }
    if (seen.current.added === top.id) return;
    if (seen.current.last === top.id) { queue(top); decider.hold([top.id], now); seen.current = { last: top.id, added: top.id }; } else { seen.current.last = top.id; setStatus(`Checking ${top.name}`); }
  }, [live, decider, careful, ja, act, card, lang, queue, st.catalog]);

  /** The button: offer whatever the camera has right now. */
  const pickNow = async () => {
    const now = Date.now(); const near = now - hits.current.at < 1500 ? hits.current.list.filter((h) => h.d < SURE + 0.08).slice(0, 8).map((h) => h.id) : [];
    if (ja) { const ids = await offer(near); if (ids.length) return askWhich(ids); return setStatus('No match yet. Hold closer and avoid glare, or search by name.'); }
    if (near.length) return askWhich(near);
    const res = now - lines.current.at < 4000 ? await identify(st.catalog, readClues(lines.current.list), lang) : null;
    if (res?.matches.length) setChoices(res.matches.map((m) => m.card)); else setStatus('No match yet. Avoid glare, or search by name.');
  };
  /** The card in view has been answered, or waved away, so it isn't asked about again. */
  const settled = (l: CatalogCard[], c: CatalogCard | null) => { const ids = l.map((x) => x.id), now = Date.now(); if (ja) careful.hold(ids, now, c?.id ?? null, !c || !hasPicture(c)); else decider.hold(ids, now); };
  const count = list.reduce((n, e) => n + e.qty, 0); const { room } = useBar(false); const { width } = useWindowDimensions();

  return <View style={{ flex: 1 }}>
    <Top title="Scan" />
    <View style={{ flex: 1 }}>
      {!perm ? null : !perm.granted ? <Empty title="Use the camera to scan" body="Cards are read on this phone. The video is never saved or sent anywhere."><Btn kind="main" label={perm.canAskAgain ? 'Allow camera' : 'Turn on Camera in phone settings'} disabled={!perm.canAskAgain} onPress={ask} /><Btn label="Search by name instead" onPress={() => setManual(true)} /></Empty>
        : !CardCamera ? <Empty title="Scanning needs the installed app" body="You can still find cards by name."><Btn label="Search by name" onPress={() => setManual(true)} /></Empty>
        : <View style={x.cam}><CardCamera style={StyleSheet.absoluteFill} running={!paused} japanese={lang === 'ja'} torch={torch && active} found={mark} fingerprints={prints} onReady={() => { setReady(true); setProblem((m) => (m?.startsWith('The camera') ? null : m)); }} onScan={(e) => onPictures(e.nativeEvent.hits, e.nativeEvent.card)} onText={(e) => void onLines(e.nativeEvent.lines)} onProblem={(e) => setProblem(e.nativeEvent.message)} />
          {last ? null : repeat && typeof repeat !== 'string' && !problem ? <View accessibilityLiveRegion="polite" style={[x.status, x.repeat]}><Icon name="checkmark-circle-outline" size={28} color={C.up} /><View style={{ flex: 1 }}><T style={{ fontWeight: '700' }} lines={1}>Already scanned: {repeat.name}, {cardNo(repeat)}</T><Dim>Have another? Change the count in Review.</Dim></View></View> : <View style={x.status}><T style={{ textAlign: 'center' }}>{problem ?? (typeof repeat === 'string' ? repeat : status)}</T></View>}</View>}
      {last ? <Animated.View pointerEvents={mode === 'bulk' ? 'auto' : 'none'} accessibilityLiveRegion="assertive" style={[x.done, { opacity: pop, transform: [{ translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}><CardImage card={last.card} width={54} /><View style={{ flex: 1 }}><T style={{ color: x.ink.color, fontWeight: '800', fontSize: 18 }}>Scanned</T><T style={{ color: x.ink.color, fontWeight: '600' }} lines={1}>{last.card.name}{last.qty > 1 ? ` ×${last.qty}` : ''}</T><T style={{ color: x.ink.color }} lines={1}>{last.card.setName}, {cardNo(last.card)}</T></View>{mode === 'bulk' ? <Pressable accessibilityRole="button" accessibilityLabel={`Undo ${last.card.name}`} onPress={undo} hitSlop={8} style={({ pressed }) => [x.undo, pressed && { opacity: 0.75 }]}><T style={{ color: '#DFFBEF', fontWeight: '700' }}>Undo</T></Pressable> : <Icon name="checkmark-circle" size={40} color={x.ink.color} />}</Animated.View> : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: flash }]} />
    </View>
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: room - 6, gap: 10 }}>
      <Slides room={width - 32} slots={[{ id: 'lang', w: 76, label: lang === 'ja' ? 'Card language: Japanese. Switch to English' : 'Card language: English. Switch to Japanese', onPress: swapLang, node: <FlagSwap lang={lang} /> },
        { id: 'mode', label: 'Scan mode', grow: true, choice: { value: mode, options: [['singles', 'Singles'], ['bulk', 'Bulk'], ['lookup', 'Lookup']], pick: (m) => pickMode(m as Mode) } },
        { id: 'auto', label: auto ? 'Auto on' : 'Auto off', text: true, on: auto, onPress: () => { setAuto(!auto); setStatus(HINT); } },
        { id: 'light', icon: torch ? 'flash' : 'flash-off', label: torch ? 'Light off' : 'Light on', on: torch, onPress: () => setTorch(!torch) }]} />
      <View style={{ flexDirection: 'row', gap: 10 }}><Btn style={{ flex: 1 }} icon="search" label="By name" onPress={() => setManual(true)} /><Btn style={{ flex: 1 }} icon="scan" label="Pick match" disabled={!perm?.granted || !ready} onPress={() => void pickNow()} /></View>
      {mode === 'lookup' ? (looked.length ? <Btn kind="main" icon="time-outline" label={`Looked at: ${looked.length} ${looked.length === 1 ? 'card' : 'cards'}`} onPress={() => { sweep(); setHistory(true); }} /> : null) : count ? <Btn kind="main" icon="albums" label={`Review ${count} ${count === 1 ? 'card' : 'cards'}`} onPress={() => setReview(true)} /> : null}
    </View>
    {choices ? <Sheet title="Which one is it?" onClose={() => { settled(choices, null); setChoices(null); }} footer={<Btn label="None of these, search by name" onPress={() => { settled(choices, null); setChoices(null); setManual(true); }} />}><View style={{ marginHorizontal: -16 }}>{choices.map((c) => <CardLine key={c.id} card={c} onPress={() => { queue(c); seen.current = { last: c.id, added: c.id }; settled(choices, c); setChoices(null); }} />)}</View></Sheet> : null}
    {manual ? <PickCard title="Find a card" onClose={() => setManual(false)} onPick={(c) => { queue(c); setManual(false); }} /> : null}
    {history ? <LookedSheet onOpen={(l) => void reopen(l)} onClose={() => setHistory(false)} /> : null}
    {looking ? <LookupSheet key={looking.card.lang + looking.card.id} {...looking} onClose={() => { decider.hold([looking.card.id], Date.now()); if (looking.from) setHistory(true); setLooking(null); }} /> : null}
    {review ? <Review list={list} setList={setTray} onClose={() => setReview(false)} /> : null}
  </View>;
}

function Review({ list, setList, onClose }: { list: Entry[]; setList: (f: (l: Entry[]) => Entry[]) => void; onClose: () => void }) {
  const st = useStore(); const [paid, setPaid] = useState(''); const [cur, setCur] = useState('USD'); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [clear, setClear] = useState(false);
  const edit = (id: number, p: Partial<Entry>) => setList((l) => l.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const q = (e: Entry) => (e.key && e.live?.live ? bestQuote(quotesFor(e.key, e.live.live), st.settings.prefer) : null);
  const totals = new Map<string, number>(); for (const e of list) { const z = q(e); if (z) totals.set(z.currency, (totals.get(z.currency) ?? 0) + z.amount * e.qty); }
  const count = list.reduce((n, e) => n + e.qty, 0); const unset = list.filter((e) => !e.key).length;
  // The printing is left open, so the new row can't pass for the same version by mistake
  const another = (id: number) => setList((l) => addVersion(l, id, (e) => ({ ...e, id: nextId++, qty: 1, auto: true, key: e.live ? onlyPrinting(e.card, e.live) : e.card.variants.length === 1 ? e.card.variants[0].key : null })));
  useEffect(() => { if (!list.length) onClose(); }, [list.length]);
  const save = async () => {
    const total = parseAmount(paid); if (total === undefined) return setErr('The total should be a number, like 120.');
    setBusy(true);
    try {
      await addCopies(st.user, [...list].reverse().map((e) => { const v = findVariant(printingsOf(e.card, e.live?.live), e.key); return { card: e.card, variantKey: v?.key ?? 'unknown', variantLabel: v?.label ?? 'Printing not set', condition: e.condition, qty: e.qty, unitCost: total === null ? null : total / count, costCurrency: cur, quote: q(e) }; }));
      setList(() => []); await st.reload(); st.say(`${count} ${count === 1 ? 'card' : 'cards'} added.`); onClose();
    } catch (e: any) { setErr(e?.message ?? 'The cards could not be saved. They are still in this list.'); setBusy(false); }
  };
  return <Sheet title={`${count} scanned`} onClose={onClose} footer={<>{err ? <Notice tone={C.down}>{err}</Notice> : null}{unset ? <Dim>{unset} without a printing. You can save now and set {unset === 1 ? 'it' : 'them'} later from Home.</Dim> : null}<Btn kind="main" busy={busy} label={`Add ${count} to binder`} onPress={save} /></>}>
    {[...totals].map(([c, v]) => <View key={c} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><View><Dim>Market value</Dim><H>{money(v, c)}</H></View><View style={{ alignItems: 'flex-end' }}><Dim>Offer at {st.settings.offer}%</Dim><H style={{ color: C.up }}>{money(calcOffer(v, st.settings.offer), c)}</H></View></View>)}
    <Chips>{[90, 85, 80, 75, 70, 65, 60].map((n) => <Chip key={n} label={`${n}%`} on={st.settings.offer === n} onPress={() => st.set('offer', n)} />)}</Chips>
    {list.map((e) => { const z = q(e); return <View key={e.id} style={{ gap: 10, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 14 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><CardImage card={e.card} width={52} /><View style={{ flex: 1 }}><T style={{ fontWeight: '600' }} lines={1}>{e.card.name}</T><Dim lines={1}>{e.card.setName}</Dim><Dim>{cardNo(e.card)}{z ? `, ${money(z.amount, z.currency)}` : e.key && e.live ? ', no price' : ''}</Dim></View><IconBtn name="trash-outline" label={`Remove ${e.card.name}`} onPress={() => setList((l) => l.filter((o) => o.id !== e.id))} /></View>
      <PrintingChips options={printingsOf(e.card, e.live?.live)} value={e.key} warn={!e.key} onChange={(key) => edit(e.id, { key, auto: false })} />
      <Chips>{(['NM', 'LP', 'MP', 'HP', 'DMG'] as const).map((c) => <Chip key={c} label={c} on={e.condition === c} onPress={() => edit(e.id, { condition: c })} />)}</Chips>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><Stepper value={e.qty} onChange={(qty) => edit(e.id, { qty })} /><Pressable accessibilityRole="button" accessibilityLabel={`Add another version of ${e.card.name}`} onPress={() => another(e.id)} style={({ pressed }) => [x.version, pressed && { opacity: 0.75 }]}><T style={{ color: '#DCD2FF', fontWeight: '700', fontSize: 15 }}>Add another version</T></Pressable></View></View>; })}
    <View style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 14, gap: 12 }}><Field label="Paid for all of these" placeholder="Optional" keyboardType="decimal-pad" value={paid} onChangeText={setPaid} hint="Split evenly across the cards." />{paid ? <CurrencyChips value={cur} onChange={setCur} /> : null}<Btn kind="danger" label="Clear the list" onPress={() => setClear(true)} /></View>
    {clear ? <Confirm title="Clear the list?" body={`${count} scanned ${count === 1 ? 'card' : 'cards'} will be dropped without saving.`} yes="Clear" danger onYes={() => setList(() => [])} onClose={() => setClear(false)} /> : null}
  </Sheet>;
}
const x = StyleSheet.create({ version: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, borderColor: C.accent, backgroundColor: 'rgba(185,164,255,0.12)' }, undo: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 24, backgroundColor: '#0A2018' }, repeat: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 }, ink: { color: '#0A2018' }, done: { position: 'absolute', left: 12, right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.up, borderRadius: 20, padding: 12 }, cam: { flex: 1, backgroundColor: '#000', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, status: { position: 'absolute', bottom: 10, left: 16, right: 16, backgroundColor: 'rgba(10,10,16,0.82)', borderRadius: 16, padding: 10 } });
