import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, AppState, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { File } from 'expo-file-system';
import { isAvailable, recognize } from '../../modules/card-ocr';
import type { CatalogCard, Condition } from '../core/types';
import { readClues } from '../core/match';
import { findVariant } from '../core/variants';
import { bestQuote, quotesFor } from '../core/prices';
import { calcOffer, money, parseAmount } from '../core/money';
import { addCopies } from '../db/binder';
import { identify } from '../db/catalog';
import { getLive, type LiveResult } from '../services/pricing';
import { useStore } from '../store';
import { Btn, C, CardImage, Chip, ChipRow, Chips, Confirm, Dim, Empty, Field, H, Icon, IconBtn, Notice, Row, Sheet, T, Top } from '../ui/kit';
import { buzz, CardLine, cardNo, ConditionChips, CurrencyChips, LangChips, PickCard, PrintingChips, printingsOf, Stepper } from '../ui/shared';

type Entry = { id: number; card: CatalogCard; live: LiveResult | null; key: string | null; auto: boolean; condition: Condition; qty: number };
let nextId = 1;
const onlyPrinting = (card: CatalogCard, r: LiveResult) => { const o = printingsOf(card, r.live); return o.length === 1 ? o[0].key : null; };
/** Kept outside the screen so switching tabs cannot lose a stack of scanned cards. */
let tray: Entry[] = [];
const watchers = new Set<() => void>();
const setTray = (f: (l: Entry[]) => Entry[]) => { tray = f(tray); watchers.forEach((w) => w()); };
const useTray = () => useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => tray);

export function Scan() {
  const st = useStore(); const [perm, ask] = useCameraPermissions();
  const cam = useRef<CameraView>(null); const [ready, setReady] = useState(false); const [size, setSize] = useState<string | undefined>();
  const [auto, setAuto] = useState(true); const [torch, setTorch] = useState(false); const [lang, setLang] = useState(st.settings.lang);
  const list = useTray(); const [status, setStatus] = useState('Hold a card inside the frame'); const [reading, setReading] = useState(false);
  const [choices, setChoices] = useState<CatalogCard[] | null>(null); const [review, setReview] = useState(false); const [manual, setManual] = useState(false); const [active, setActive] = useState(true);
  const busy = useRef(false); const byHandNext = useRef(false); const seen = useRef<{ last: string | null; added: string | null }>({ last: null, added: null });
  useEffect(() => { const s = AppState.addEventListener('change', (x) => setActive(x === 'active')); return () => s.remove(); }, []);

  // Scan feedback: a white flash, a shutter sound, and the card itself with a check mark
  const player = useAudioPlayer(require('../../assets/scanned.wav'));
  const flash = useRef(new Animated.Value(0)).current; const pop = useRef(new Animated.Value(0)).current;
  const [last, setLast] = useState<CatalogCard | null>(null);
  useEffect(() => { void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {}); }, []);
  const cue = useCallback((card: CatalogCard) => {
    buzz(); setLast(card);
    flash.stopAnimation(); pop.stopAnimation(); flash.setValue(0.9); pop.setValue(0);
    Animated.timing(flash, { toValue: 0, duration: 380, useNativeDriver: true }).start();
    Animated.sequence([Animated.timing(pop, { toValue: 1, duration: 140, useNativeDriver: true }), Animated.delay(1700), Animated.timing(pop, { toValue: 0, duration: 260, useNativeDriver: true })]).start(({ finished }) => { if (finished) setLast(null); });
    if (st.settings.sound) void player.seekTo(0).then(() => player.play()).catch(() => {});
  }, [flash, pop, player, st.settings.sound]);

  const queue = useCallback((card: CatalogCard) => {
    const id = nextId++;
    cue(card);
    setTray((l) => [{ id, card, live: null, key: card.variants.length === 1 ? card.variants[0].key : null, auto: true, condition: st.settings.condition, qty: 1 }, ...l]);
    setStatus(`Added ${card.name}, ${cardNo(card)}`);
    void getLive(st.user, st.catalog, st.client, card.lang, card.id).catch(() => ({ live: null, fetchedAt: null, state: 'offline' as const })).then((live) => setTray((l) => l.map((e) => (e.id === id ? { ...e, live, key: e.auto ? onlyPrinting(e.card, live) : e.key } : e))));
  }, [cue, st.user, st.catalog, st.client, st.settings.condition]);

  const look = useCallback(async (byHand: boolean) => {
    if (busy.current || !cam.current) return;
    busy.current = true; if (byHand) setReading(true);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.7, shutterSound: false });
      if (!pic?.uri) return;
      const lines = await recognize(pic.uri, lang === 'ja' ? 'japanese' : 'latin').finally(() => { try { new File(pic.uri).delete(); } catch { /* temporary file, the system clears it */ } });
      const res = await identify(st.catalog, readClues(lines), lang);
      const top = res.matches[0]?.card;
      if (byHand) {
        if (!top) setStatus('No match. Move closer, avoid glare, or search by name.');
        else if (res.confident) { queue(top); seen.current = { last: top.id, added: top.id }; } else setChoices(res.matches.map((m) => m.card));
        return;
      }
      if (res.confident && top) {
        // Two reads in a row must agree. The same card is not added again until it leaves the frame.
        if (seen.current.added === top.id) return;
        if (seen.current.last === top.id) { queue(top); seen.current = { last: top.id, added: top.id }; } else { seen.current = { last: top.id, added: seen.current.added }; setStatus(`Checking ${top.name}`); }
      } else {
        if (lines.length < 3) seen.current = { last: null, added: null };
        else seen.current.last = null;
        setStatus(lines.length < 3 ? 'Hold a card inside the frame' : top ? 'Hold steady, or tap Read card' : 'Reading. Avoid glare and fill the frame.');
      }
    } catch (e: any) { setStatus(e?.message?.includes('Expo Go') ? e.message : 'The camera missed that one. Trying again.'); } finally { busy.current = false; setReading(false); }
  }, [lang, queue, st.catalog]);

  const paused = !!choices || review || manual || !active;
  useEffect(() => {
    if (!auto || !ready || paused || !isAvailable) return;
    let on = true;
    void (async () => { while (on) { if (!byHandNext.current) await look(false); await new Promise((r) => setTimeout(r, 250)); } })();
    return () => { on = false; };
  }, [auto, ready, paused, look]);

  const onReady = async () => {
    setReady(true);
    try {
      // About 2 megapixels reads small print well and stays quick
      const sizes = (await cam.current?.getAvailablePictureSizesAsync()) ?? [];
      const best = sizes.map((n) => ({ n, px: n.split('x').map(Number).reduce((a, b) => a * b, 1) })).filter((x) => x.px >= 1_800_000).sort((a, b) => a.px - b.px)[0];
      if (best) setSize(best.n);
    } catch { /* default size still works */ }
  };
  const count = list.reduce((n, e) => n + e.qty, 0);

  return <View style={{ flex: 1 }}>
    <Top title="Scan" right={<IconBtn name={torch ? 'flash' : 'flash-off'} label={torch ? 'Light off' : 'Light on'} onPress={() => setTorch(!torch)} />} />
    <View style={{ flex: 1 }}>
      {!perm ? null : !perm.granted ? <Empty title="Use the camera to scan" body="Cards are read on this phone. Photos are deleted right after and never sent anywhere."><Btn kind="main" label={perm.canAskAgain ? 'Allow camera' : 'Turn on Camera in phone settings'} disabled={!perm.canAskAgain} onPress={ask} /><Btn label="Search by name instead" onPress={() => setManual(true)} /></Empty>
        : <View style={x.cam}><CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" autofocus="off" enableTorch={torch} animateShutter={false} pictureSize={size} active={active} onCameraReady={onReady} />
          <View pointerEvents="none" style={[x.frame, last && { borderColor: C.up }]} />
          {last ? null : <View style={x.status}><T style={{ textAlign: 'center' }}>{status}</T></View>}</View>}
      {last ? <Animated.View pointerEvents="none" accessibilityLiveRegion="assertive" style={[x.done, { opacity: pop, transform: [{ translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}><CardImage card={last} width={54} /><View style={{ flex: 1 }}><T style={{ color: x.ink.color, fontWeight: '800', fontSize: 18 }}>Scanned</T><T style={{ color: x.ink.color, fontWeight: '600' }} lines={1}>{last.name}</T><T style={{ color: x.ink.color }} lines={1}>{last.setName}, {cardNo(last)}</T></View><Icon name="checkmark-circle" size={40} color={x.ink.color} /></Animated.View> : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: flash }]} />
    </View>
    <View style={{ padding: 12, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><LangChips value={lang} onChange={(l) => { setLang(l); st.set('lang', l); seen.current = { last: null, added: null }; }} /><Chip label={auto ? 'Auto on' : 'Auto off'} on={auto} onPress={() => setAuto(!auto)} /><Chip label={st.settings.sound ? 'Sound on' : 'Sound off'} on={st.settings.sound} onPress={() => st.set('sound', !st.settings.sound)} /></View>
      <View style={{ flexDirection: 'row', gap: 10 }}><Btn style={{ flex: 1 }} icon="search" label="By name" onPress={() => setManual(true)} /><Btn style={{ flex: 1 }} icon="scan" label="Read card" busy={reading} disabled={!perm?.granted || !ready} onPress={() => { setReading(true); byHandNext.current = true; void (async () => { while (busy.current) await new Promise((r) => setTimeout(r, 60)); await look(true); byHandNext.current = false; setReading(false); })(); }} /></View>
      {count ? <Btn kind="main" icon="albums" label={`Review ${count} ${count === 1 ? 'card' : 'cards'}`} onPress={() => setReview(true)} /> : null}
    </View>
    {choices ? <Sheet title="Which one is it?" onClose={() => setChoices(null)} footer={<Btn label="None of these, search by name" onPress={() => { setChoices(null); setManual(true); }} />}><View style={{ marginHorizontal: -16 }}>{choices.map((c) => <CardLine key={c.id} card={c} onPress={() => { queue(c); seen.current = { last: c.id, added: c.id }; setChoices(null); }} />)}</View></Sheet> : null}
    {manual ? <PickCard title="Find a card" onClose={() => setManual(false)} onPick={(c) => { queue(c); setManual(false); }} /> : null}
    {review ? <Review list={list} setList={setTray} onClose={() => setReview(false)} /> : null}
  </View>;
}

function Review({ list, setList, onClose }: { list: Entry[]; setList: (f: (l: Entry[]) => Entry[]) => void; onClose: () => void }) {
  const st = useStore(); const [paid, setPaid] = useState(''); const [cur, setCur] = useState('USD'); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [clear, setClear] = useState(false);
  const edit = (id: number, p: Partial<Entry>) => setList((l) => l.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const q = (e: Entry) => (e.key && e.live?.live ? bestQuote(quotesFor(e.key, e.live.live), st.settings.prefer) : null);
  const totals = new Map<string, number>(); for (const e of list) { const z = q(e); if (z) totals.set(z.currency, (totals.get(z.currency) ?? 0) + z.amount * e.qty); }
  const count = list.reduce((n, e) => n + e.qty, 0); const unset = list.filter((e) => !e.key).length;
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
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><Chips>{(['NM', 'LP', 'MP', 'HP', 'DMG'] as const).map((c) => <Chip key={c} label={c} on={e.condition === c} onPress={() => edit(e.id, { condition: c })} />)}</Chips><Stepper value={e.qty} onChange={(qty) => edit(e.id, { qty })} /></View></View>; })}
    <View style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 14, gap: 12 }}><Field label="Paid for all of these" placeholder="Optional" keyboardType="decimal-pad" value={paid} onChangeText={setPaid} hint="Split evenly across the cards." />{paid ? <CurrencyChips value={cur} onChange={setCur} /> : null}<Btn kind="danger" label="Clear the list" onPress={() => setClear(true)} /></View>
    {clear ? <Confirm title="Clear the list?" body={`${count} scanned ${count === 1 ? 'card' : 'cards'} will be dropped without saving.`} yes="Clear" danger onYes={() => setList(() => [])} onClose={() => setClear(false)} /> : null}
  </Sheet>;
}
const x = StyleSheet.create({ ink: { color: '#07210F' }, done: { position: 'absolute', left: 12, right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.up, borderRadius: 14, padding: 12 }, cam: { flex: 1, backgroundColor: '#000', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, frame: { height: '82%', aspectRatio: 0.717, borderWidth: 3, borderColor: C.accent, borderRadius: 14 }, status: { position: 'absolute', bottom: 10, left: 16, right: 16, backgroundColor: '#101418D9', borderRadius: 10, padding: 10 } });
