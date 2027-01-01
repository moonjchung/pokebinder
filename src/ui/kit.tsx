import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Lang } from '../core/types';
import { setSymbol } from '../core/symbols';
import { imageUrl } from '../services/tcgdex';
import { foil, Frost, page } from './glass';
import { useDock, type Slot } from './dock';
import { C, glass, pill } from './theme';

export { C };
export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const Icon = ({ name, size = 22, color = C.text }: { name: IconName; size?: number; color?: string }) => <Ionicons name={name} size={size} color={color} />;

type TP = { children: React.ReactNode; style?: any; lines?: number };
export const T = ({ children, style, lines }: TP) => <Text style={[s.t, style]} numberOfLines={lines}>{children}</Text>;
export const Dim = ({ children, style, lines }: TP) => <Text style={[s.dim, style]} numberOfLines={lines}>{children}</Text>;
export const H = ({ children, style }: TP) => <Text accessibilityRole="header" style={[s.h, style]}>{children}</Text>;

export function Btn({ label, onPress, kind = 'plain', icon, disabled, busy, style }: { label: string; onPress: () => void; kind?: 'main' | 'plain' | 'danger'; icon?: IconName; disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle> }) {
  const color = kind === 'main' ? C.onAccent : kind === 'danger' ? C.down : C.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }} disabled={disabled || busy} onPress={onPress} style={({ pressed }) => [s.btn, kind === 'main' && foil, (disabled || busy) && { opacity: 0.45 }, pressed && { opacity: 0.75 }, style]}>
      {busy ? <ActivityIndicator color={color} size="small" /> : icon ? <Icon name={icon} size={19} color={color} /> : null}
      <Text style={[s.btnT, { color }]}>{label}</Text>
    </Pressable>
  );
}
export function IconBtn({ name, label, onPress, color, disabled, tight, on }: { name: IconName; label: string; onPress: () => void; color?: string; disabled?: boolean; tight?: boolean; on?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={on === undefined ? undefined : { expanded: on }} disabled={disabled} onPress={onPress} hitSlop={4} style={({ pressed }) => [s.iconBtn, tight && { height: 36 }, on && foil, (pressed || disabled) && { opacity: 0.5 }]}><Icon name={name} color={on ? C.onAccent : color} size={22} /></Pressable>;
}
/** A round button that stands on its own beside text. */
export const Round = ({ name, label, onPress, disabled }: { name: IconName; label: string; onPress: () => void; disabled?: boolean }) => <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({ pressed }) => [pill, { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }, (pressed || disabled) && { opacity: 0.5 }]}><Icon name={name} size={21} /></Pressable>;
/** Small flags for the card language. Drawn here, because emoji flags look different on every phone. */
export const Flag = ({ lang }: { lang: Lang }) => <View style={{ borderRadius: 4, overflow: 'hidden' }}>{lang === 'ja'
  ? <Svg width={30} height={20} viewBox="0 0 30 20"><Rect width={30} height={20} fill="#FFFFFF" /><Circle cx={15} cy={10} r={6} fill="#C8203C" /></Svg>
  : <Svg width={30} height={20} viewBox="0 0 39 26"><Rect width={39} height={26} fill="#FFFFFF" /><Path d="M0 1H39M0 5H39M0 9H39M0 13H39M0 17H39M0 21H39M0 25H39" stroke="#C8203C" strokeWidth={2} /><Rect width={18} height={14} fill="#2B3F78" /><Path d="M3 3h.01M7 3h.01M11 3h.01M15 3h.01M5 7h.01M9 7h.01M13 7h.01M3 11h.01M7 11h.01M11 11h.01M15 11h.01" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" /></Svg>}</View>;
/** The flag of the language in use, with a mark that says it can be switched. */
export const FlagSwap = ({ lang }: { lang: Lang }) => <><Flag lang={lang} /><Icon name="swap-horizontal" size={15} /></>;
export function Chip({ label, on, onPress, tone }: { label: string; on?: boolean; onPress: () => void; tone?: string }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress} hitSlop={4} style={[s.chip, on && foil, tone && !on ? { borderColor: tone } : null]}><Text style={[s.chipT, on && { color: C.onAccent }, tone && !on ? { color: tone } : null]}>{label}</Text></Pressable>;
}
export const Chips = ({ children }: { children: React.ReactNode }) => <View style={s.chips}>{children}</View>;
export const ChipRow = ({ children }: { children: React.ReactNode }) => <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>{children}</ScrollView>;

export function Field({ label, hint, style, ...p }: TextInputProps & { label: string; hint?: string }) {
  return <View style={style as any}><Dim style={{ marginBottom: 6 }}>{label}</Dim><TextInput accessibilityLabel={label} placeholderTextColor="#A9A7BC" {...p} style={s.input} />{hint ? <Dim style={{ marginTop: 5, fontSize: 13 }}>{hint}</Dim> : null}</View>;
}

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const ins = useSafeAreaInsets();
  // Pulling down closes it, from anywhere on a short one and from the title on one that scrolls
  const y = useSharedValue(0); const pull = usePanGesture({ maxPointers: 1, activeOffsetY: 14, failOffsetY: -8, failOffsetX: [-24, 24],
    onUpdate: (e) => { 'worklet'; y.value = Math.max(0, e.translationY); },
    onDeactivate: (e) => { 'worklet'; if (!e.canceled && (e.translationY > 90 || (e.translationY > 30 && e.velocityY > 800))) scheduleOnRN(onClose); else y.value = withTiming(0, { duration: 180 }); } });
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {/* A pop-up is a window of its own, so gestures need a root of their own in it */}
      <GestureHandlerRootView style={{ flex: 1 }}><KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={s.sheetWrap}>
        <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} />
        <GestureDetector gesture={pull}><Animated.View collapsable={false} style={[s.sheet, { marginBottom: Math.max(ins.bottom, 10) + 4 }, place]}><Frost deep target={page} shape={{ borderRadius: 30 }} />
          <View style={s.grip} />
          <View style={s.sheetHead}><H style={{ flex: 1 }}>{title}</H><IconBtn name="close" label="Close" onPress={onClose} /></View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 16, paddingHorizontal: 16, paddingBottom: 12 }}>{children}</ScrollView>
          {footer ? <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 10 }}>{footer}</View> : null}
        </Animated.View></GestureDetector>
      </KeyboardAvoidingView></GestureHandlerRootView>
    </Modal>
  );
}
/** In-app confirmation, used before anything is deleted or replaced. */
export const Confirm = ({ title, body, yes, danger, onYes, onClose }: { title: string; body: string; yes: string; danger?: boolean; onYes: () => void; onClose: () => void }) => (
  <Sheet title={title} onClose={onClose} footer={<><Btn kind={danger ? 'danger' : 'main'} label={yes} onPress={() => { onClose(); onYes(); }} /><Btn label="Cancel" onPress={onClose} /></>}><T>{body}</T></Sheet>
);

export type Pic = { lang: Lang; serieId: string | null; setId: string; num: string; name: string };
export function CardImage({ card, width, high, dim }: { card: Pic; width: number; high?: boolean; dim?: boolean }) {
  const [bad, setBad] = useState(false);
  const uri = imageUrl(card, high ? 'high' : 'low');
  const box = { width, height: width * 1.395, borderRadius: width * 0.05, backgroundColor: C.raised };
  if (!uri || bad) return <View accessibilityLabel={`${card.name}, no picture`} style={[box, s.noPic, dim && { opacity: 0.4 }]}><Text style={{ color: C.dim, fontSize: Math.max(10, width * 0.1), textAlign: 'center' }} numberOfLines={3}>{card.name}</Text><Text style={{ color: C.dim, fontSize: Math.max(10, width * 0.1) }}>{card.num}</Text></View>;
  return <Image accessibilityLabel={card.name} source={{ uri }} style={[box, dim && { opacity: 0.32 }]} contentFit="cover" cachePolicy="disk" recyclingKey={uri} onError={() => setBad(true)} />;
}

/** The set's symbol on a light shape, because most are dark. It shows up once the picture is there, and takes no room for sets without one. */
export function SetSymbol({ serieId, setId, name }: { serieId: string | null; setId: string; name: string }) {
  const m = setSymbol(serieId, setId); const [ready, setReady] = useState(false); const [bad, setBad] = useState(false);
  if (!m || bad) return null;
  return <View accessible={ready} accessibilityRole="image" accessibilityLabel={`${name} set symbol`} style={[{ borderRadius: 12, backgroundColor: '#ECEAF6', alignItems: 'center', justifyContent: 'center', opacity: ready ? 1 : 0 }, m.box]}><View style={[{ overflow: 'hidden' }, m.view]}><Image source={{ uri: m.uri }} style={[{ position: 'absolute' }, m.pic]} contentFit="fill" cachePolicy="disk" onLoad={() => setReady(true)} onError={() => setBad(true)} /></View></View>;
}

const GRADE_COLOR: Record<string, string> = { NM: '#7DE6B8', LP: '#C9DE86', MP: '#EFCB63', HP: '#F6B26B', DMG: '#FF9CA1' };
/** Condition or grade, always in words as well as colour. */
export const CondBadge = ({ condition, grader, grade }: { condition: string; grader: string; grade: string }) => <View style={{ backgroundColor: grader ? C.text : GRADE_COLOR[condition] ?? C.dim, borderRadius: 5, paddingHorizontal: 5 }}><Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ color: C.bg, fontSize: 12, lineHeight: 17, fontWeight: '800' }}>{grader ? `${grader} ${grade}` : condition}</Text></View>;

export function LineChart({ points, width, height = 120, color = C.up }: { points: { day: string; v: number }[]; width: number; height?: number; color?: string }) {
  if (points.length < 2 || width < 40) return null;
  const t = points.map((p) => Date.parse(p.day)); const vs = points.map((p) => p.v);
  const lo = Math.min(...vs), hi = Math.max(...vs); const pad = 6;
  const x = (i: number) => pad + ((t[i] - t[0]) / Math.max(1, t[t.length - 1] - t[0])) * (width - pad * 2);
  const y = (v: number) => (hi === lo ? height / 2 : pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const last = points.length - 1;
  return <Svg width={width} height={height}><Path d={`${d} L${x(last)} ${height} L${x(0)} ${height} Z`} fill={color} opacity={0.12} /><Path d={d} stroke={color} strokeWidth={9} opacity={0.16} fill="none" strokeLinejoin="round" /><Path d={d} stroke={color} strokeWidth={2.4} fill="none" strokeLinejoin="round" /><Circle cx={x(last)} cy={y(vs[last])} r={4} fill={color} /></Svg>;
}

export const Bar = ({ value }: { value: number }) => <View style={s.bar}><View style={{ width: `${Math.min(100, Math.max(0, value * 100))}%`, height: '100%', backgroundColor: value >= 1 ? C.up : C.accent, borderRadius: 3 }} /></View>;
export const Empty = ({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) => <View style={s.empty}><H>{title}</H><Dim style={{ textAlign: 'center', marginBottom: 6 }}>{body}</Dim>{children}</View>;
export const Notice = ({ children, tone = C.warn }: { children: React.ReactNode; tone?: string }) => <View style={[s.notice, { borderLeftColor: tone }]}><Text style={s.t}>{children}</Text></View>;
/** A page's title. Its buttons, Back included, go in the row above the tabs, where a thumb reaches them. */
export function Top({ title, sub, onBack, dock = [] }: { title: string; sub?: React.ReactNode; onBack?: () => void; dock?: Slot[] }) {
  useDock(onBack ? [{ id: 'back', icon: 'arrow-back', label: 'Back', onPress: onBack, ...(dock.length ? {} : { text: true, grow: true }) }, ...dock] : dock);
  return <View style={s.top}><Text accessibilityRole="header" numberOfLines={1} style={[s.topT, { flex: 1 }]}>{title}</Text>{sub}</View>;
}
export const Row = ({ children, onPress, label, style }: { children: React.ReactNode; onPress?: () => void; label?: string; style?: StyleProp<ViewStyle> }) =>
  <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} disabled={!onPress} onPress={onPress} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.raised }, style]}>{children}</Pressable>;

/** A titled block of rows, with an optional action beside the title. */
export const Panel = ({ title, action, actionLabel, onAction, style, children }: { title: string; action?: string; actionLabel?: string; onAction?: () => void; style?: StyleProp<ViewStyle>; children: React.ReactNode }) =>
  <View style={[glass, { borderRadius: 22, overflow: 'hidden', paddingBottom: 6 }, style]}><View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: 16 }}><H style={{ flex: 1 }}>{title}</H>{action ? <Pressable accessibilityRole="button" accessibilityLabel={actionLabel ?? action} onPress={onAction} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 48, paddingHorizontal: 16 }, pressed && { opacity: 0.6 }]}><Icon name="add" size={20} color={C.accent} /><T style={{ color: C.accent, fontWeight: '700' }}>{action}</T></Pressable> : null}</View>{children}</View>;

export const s = StyleSheet.create({
  t: { color: C.text, fontSize: 16, lineHeight: 22 }, dim: { color: C.dim, fontSize: 14, lineHeight: 19 }, h: { color: C.text, fontSize: 19, fontWeight: '700', lineHeight: 25 },
  btn: { ...pill, minHeight: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 }, btnT: { fontSize: 16, fontWeight: '600' },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  chip: { ...pill, minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 20 }, chipT: { color: C.text, fontSize: 14, fontWeight: '600' }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { minHeight: 50, borderRadius: 18, backgroundColor: 'rgba(6,5,12,0.42)', color: C.text, fontSize: 16, paddingHorizontal: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  sheetWrap: { flex: 1, backgroundColor: 'rgba(6,5,12,0.42)' }, sheet: { marginHorizontal: 8, borderRadius: 30, paddingBottom: 14, maxHeight: '88%' }, grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.38)', marginTop: 10 }, sheetHead: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, paddingVertical: 4 },
  noPic: { alignItems: 'center', justifyContent: 'center', padding: 4, borderWidth: 1, borderColor: C.line }, bar: { height: 6, borderRadius: 3, backgroundColor: C.raised, overflow: 'hidden' },
  empty: { alignItems: 'center', padding: 28, gap: 10 }, notice: { backgroundColor: C.raised, borderLeftWidth: 4, borderRadius: 12, padding: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16 }, topT: { color: C.text, fontSize: 24, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
});
