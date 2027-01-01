import React, { useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent, type TextInputProps } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { echo, spread, tuck, type Box, type Tuck } from '../core/dock';
import { BAR, BAR_SIDE, Depth, foil, Frost, page, ROW } from './glass';
import { C } from './theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Input = { value: string; onChange: (v: string) => void; placeholder: string } & Pick<TextInputProps, 'returnKeyType'>;
/** One button of the row above the tabs. `choice` and `field` slide out sideways when it is tapped. */
export type Slot = {
  id: string; /** Read out loud, and shown when `text` is set to true. */ label: string; text?: boolean | string; icon?: IconName; onPress?: () => void;
  on?: boolean; tone?: string; main?: boolean; grow?: boolean; end?: boolean; /** Something drawn instead of words, `w` wide. */ node?: React.ReactNode; w?: number;
  choice?: { value: string; options: [string, string][]; pick: (k: string) => void }; field?: Input; /** A box that is always open. */ input?: Input;
};

// The row belongs to whichever page is on top. It lives outside React's tree so that a page handing over its buttons never draws the app again.
const rows = new Map<number, { key: string; slots: Slot[] }>(); const heard = new Set<() => void>(); let version = 0;
let state: Tuck = { turn: 0, hidden: false }, dragged = false, held = false, typingHere = false;
const tell = () => { version++; heard.forEach((f) => f()); };
const useDockState = () => useSyncExternalStore((f) => { heard.add(f); return () => heard.delete(f); }, () => version);
export const showDock = () => { dragged = false; if (state.hidden) { state = { turn: 0, hidden: false }; tell(); } else state = { turn: 0, hidden: false }; };

/** What a row looks like, without what its buttons do. */
const face = (key: string, slots: Slot[]) => key + JSON.stringify(slots.map((s) => [s.id, s.label, s.text, s.icon, s.on, s.tone, s.main, s.grow, s.w, s.choice?.value, s.choice?.options, s.field?.value, s.input?.value, s.input?.placeholder]));
/** Puts a page's buttons above the tabs for as long as the page is open. */
export function useDock(slots: Slot[]) {
  const depth = useContext(Depth), key = useId(); const looks = useRef('');
  useEffect(() => { if (slots.length) rows.set(depth, { key, slots }); else if (rows.get(depth)?.key === key) rows.delete(depth);
    // Swiping quickly through cards must not redraw the bar for each one
    const now = face(key, slots); if (now !== looks.current) { looks.current = now; tell(); } });
  useEffect(() => { showDock(); return () => { if (rows.get(depth)?.key === key) { rows.delete(depth); showDock(); tell(); } }; }, [depth, key]);
}
/** Hand these to a page's list, and the row tucks away while scrolling down. Only a finger counts, not a list that is put back in place. */
export function onTuck(e: NativeSyntheticEvent<NativeScrollEvent>) {
  if (!dragged || held) return; const n = e.nativeEvent; const next = tuck(state, n.contentOffset.y, n.contentSize.height - n.layoutMeasurement.height);
  const changed = next.hidden !== state.hidden; state = next; if (changed) tell();
}
export const tucks = { onScroll: onTuck, onScrollBeginDrag: () => { dragged = true; }, scrollEventThrottle: 32 };

const EASE = { duration: 280, easing: Easing.bezier(0.2, 0.8, 0.2, 1) };
const FULL = BAR + ROW + 6;

/** The floating bar: the page's own buttons, and the tabs under them. With the keyboard up, only a row that is being typed in stays, right above the keys. */
export function DockBar({ depth, gap, typing, lift, tabs }: { depth: number; gap: number; typing: boolean; lift: number; tabs: React.ReactNode }) {
  useDockState(); const { width } = useWindowDimensions(); const [reader, setReader] = useState(false);
  useEffect(() => { void AccessibilityInfo.isScreenReaderEnabled().then(setReader); const s = AccessibilityInfo.addEventListener('screenReaderChanged', setReader); return () => s.remove(); }, []);
  useEffect(showDock, [depth]);
  const row = rows.get(depth); const alone = typing && typingHere && !!row; const tucked = state.hidden && !reader && !typing; const open = !!row && !tucked;
  const h = alone ? ROW + 12 : open ? FULL : BAR;
  const size = useAnimatedStyle(() => ({ height: withTiming(h, EASE) }), [h]); const fade = useAnimatedStyle(() => ({ opacity: withTiming(open ? 1 : 0, { duration: 180 }) }), [open]);
  return <Animated.View style={[{ position: 'absolute', left: BAR_SIDE, right: BAR_SIDE, bottom: alone ? lift + 8 : gap, borderRadius: BAR / 2, overflow: 'hidden', display: typing && !alone ? 'none' : 'flex' }, size]}>
    <Frost key={String(depth > 0)} still={depth > 0} target={page} shape={{ borderRadius: BAR / 2 }} />
    <Animated.View pointerEvents={open ? 'auto' : 'none'} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', left: 6, right: 6, top: 6, height: ROW }, fade]}>{row ? <Slides key={row.key} slots={row.slots} room={width - BAR_SIDE * 2 - 12} live={() => rows.get(depth)?.slots} /> : null}</Animated.View>
    {alone ? null : <View style={{ position: 'absolute', left: 5, right: 5, bottom: 5, height: BAR - 10, flexDirection: 'row' }}>{tabs}</View>}
  </Animated.View>;
}

function Spot({ box, z = 1, children }: { box: Box; z?: number; children: React.ReactNode }) {
  const { x, w, seen } = box;
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(x, EASE) }], width: withTiming(w, EASE), opacity: withTiming(seen ? 1 : 0, { duration: 180 }) }), [x, w, seen]);
  return <Animated.View pointerEvents={seen ? 'auto' : 'none'} importantForAccessibility={seen ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, zIndex: z }, st]}>{children}</Animated.View>;
}
const words = (s: Slot) => (s.choice ? s.choice.options.find(([k]) => k === s.choice!.value)?.[1] ?? '' : typeof s.text === 'string' ? s.text : s.text ? s.label : '');

/** A text box that keeps its own text while typing. The page hears each letter, but its answer comes back a moment later, and putting that in the box would undo letters typed since. */
function Typed({ value, onChangeText, ...p }: TextInputProps & { value: string; onChangeText: (v: string) => void }) {
  const [text, setText] = useState(value); const sent = useRef<string[]>([]);
  useEffect(() => { const e = echo(sent.current, value); sent.current = e.waiting; if (e.outside) setText(value); }, [value]);
  return <TextInput {...p} value={text} onChangeText={(v) => { sent.current.push(v); setText(v); onChangeText(v); }} />;
}
/** A row of buttons whose choices slide out sideways. A choice left open closes by itself, so the other buttons always come back. */
export function Slides({ slots, room, live }: { slots: Slot[]; room: number; /** The page's newest buttons, which can be ahead of what is drawn. */ live?: () => Slot[] | undefined }) {
  const hold = !!live, now = (s: Slot) => live?.()?.find((o) => o.id === s.id) ?? s;
  const [tapped, setOpen] = useState<string | null>(null); const [wide, setWide] = useState<Record<string, number>>({}); const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // Coming back to a page with a search still in it shows the search
  const open = (tapped && slots.some((s) => s.id === tapped) ? tapped : null) ?? slots.find((s) => s.field?.value)?.id ?? null; const opened = slots.find((s) => s.id === open);
  useEffect(() => { if (!hold) return; held = !!open; return () => { held = false; }; }, [open, hold]);
  useEffect(() => { scroll.current?.scrollTo({ x: 0, animated: false }); if (!opened?.choice) return; const t = setTimeout(() => setOpen(null), 8000); return () => clearTimeout(t); }, [open]);
  useEffect(() => () => { if (hold) typingHere = false; }, [hold]);
  const all = [...new Set(slots.flatMap((s) => [words(s), typeof s.text === 'string' ? s.text : '', ...(s.choice?.options.map(([, l]) => l) ?? [])]).filter(Boolean))];
  const len = (t: string) => (t ? wide[t] ?? t.length * 8.5 : 0); const shown = (s: Slot) => (s.choice && !s.icon && typeof s.text === 'string' ? s.text : words(s));
  const iconic = (s: Slot) => !!s.icon && !s.text;
  const at = spread(slots.map((s) => ({ id: s.id, icon: iconic(s), field: !!s.field, grow: s.grow || !!s.input, end: s.end, soft: !!s.text && !s.icon && !s.choice, options: s.choice?.options.map(([, l]) => len(l)), value: s.choice?.options.findIndex(([k]) => k === s.choice!.value),
    w: s.w ?? (s.input ? 120 : iconic(s) ? 48 : Math.ceil(len(shown(s))) + 28 + (s.icon ? 26 : 0) + (s.choice ? 19 : 0)) })), room, open);
  const box = (s: Slot, f: Input, auto: boolean) => <Typed accessibilityLabel={s.label} autoFocus={auto} value={f.value} onChangeText={(v) => { const n = now(s); (n.field ?? n.input)?.onChange(v); }} placeholder={f.placeholder} placeholderTextColor="#A9A7BC" autoCorrect={false} returnKeyType={f.returnKeyType ?? 'search'} maxFontSizeMultiplier={1.3}
    onFocus={() => { if (hold) { typingHere = true; tell(); } }} onBlur={() => { if (hold) { typingHere = false; tell(); } }} style={x.input} />;
  return <View style={{ height: ROW }}>
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', opacity: 0, flexDirection: 'row', width: 4000 }}>{all.map((t) => <Text key={t} maxFontSizeMultiplier={1.3} numberOfLines={1} style={x.t} onLayout={(e) => { const w = Math.ceil(e.nativeEvent.layout.width) + 1; setWide((o) => (o[t] === w ? o : { ...o, [t]: w })); }}>{t}</Text>)}</View>
    <ScrollView ref={scroll} horizontal scrollEnabled={at.width > room + 1} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ width: at.width, height: ROW }}>
      {slots.map((s) => {
        const c = s.choice, f = s.field, me = open === s.id, icon = iconic(s);
        const tap = () => { if (f) { if (me) { now(s).field?.onChange(''); setOpen(null); } else setOpen(s.id); } else if (c) setOpen(me ? null : s.id); else now(s).onPress?.(); };
        const color = s.main || s.on ? C.onAccent : s.tone ?? C.text;
        return <React.Fragment key={s.id}>
          {c ? c.options.map(([k, l], i) => { const b = at.options[s.id][i], mine = k === c.value, shut = mine && !icon && !me; const lit = mine && me;
            return <Spot key={k} box={b} z={mine ? 3 : 2}><Pressable accessibilityRole="button" accessibilityLabel={shut ? `${s.label}: ${l}` : l} accessibilityState={shut ? { expanded: false } : { selected: mine }} onPress={() => { if (shut) return setOpen(s.id); if (!mine) now(s).choice?.pick(k); setOpen(null); }} style={({ pressed }) => [x.b, shut && x.pick, lit && foil, pressed && { opacity: 0.7 }]}>
              <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[x.t, lit && { color: C.onAccent }]}>{shut ? shown(s) : l}</Text>{shut ? <Ionicons name="chevron-forward" size={14} color={C.text} /> : null}</Pressable></Spot>; }) : null}
          {f ? <Spot box={at.field[s.id]}>{me ? box(s, f, !f.value) : null}</Spot> : null}
          {c && !icon ? null : <Spot box={at.slots[s.id]} z={4}>{s.input ? box(s, s.input, false)
            : <Pressable accessibilityRole="button" accessibilityLabel={f && me ? `Close ${s.label.toLowerCase()}` : s.label} accessibilityState={c || f ? { expanded: me } : s.on === undefined ? undefined : { selected: s.on }} onPress={tap} style={({ pressed }) => [x.b, (s.main || s.on) && foil, pressed && { opacity: 0.7 }]}>
              {s.node ?? <>{s.icon ? <Ionicons name={s.icon} size={21} color={color} /> : null}{icon ? null : <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[x.t, { color }]}>{words(s)}</Text>}</>}</Pressable>}</Spot>}
        </React.Fragment>; })}
    </ScrollView></View>;
}
const x = StyleSheet.create({
  b: { flex: 1, borderRadius: ROW / 2, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', backgroundColor: '#262235', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, overflow: 'hidden' },
  pick: { borderColor: C.accent, backgroundColor: '#3A3358' }, t: { color: C.text, fontSize: 15, fontWeight: '700' },
  input: { flex: 1, borderRadius: ROW / 2, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', backgroundColor: '#0B0A11', color: C.text, fontSize: 16, paddingHorizontal: 16, paddingVertical: 0 },
});
