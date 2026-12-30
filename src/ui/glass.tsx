import React, { createContext, createRef, useContext, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Lang } from '../core/types';
import { imageUrl } from '../services/tcgdex';
import { C, FOIL, frost, frostSolid } from './theme';

type Ref = React.RefObject<React.ComponentRef<typeof View> | null>;
/** Android 12 brought quick blurring. Older phones get a nearly solid panel instead. */
export const CAN_BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
/** Off when the user turned live blur off in Settings. */
export const LiveBlur = createContext(true);
/** Everything behind the tab bar and the pop-ups. */
export const page: Ref = createRef();

/** Live blur of what is behind, with the glass over it. Fills its parent, which sets the shape. It must not sit inside its own target. */
export function Frost({ target, shape, deep, still }: { target: Ref; shape: ViewStyle; deep?: boolean; still?: boolean }) {
  // expo-blur 58 connects to its target just after it mounts, and that puts the strength back to a faint default.
  // Changing the strength once it is connected makes it stick.
  const [set, setSet] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSet(true), 60); return () => clearTimeout(t); }, []);
  const live = useContext(LiveBlur) && CAN_BLUR && !still;
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    {live ? <BlurView blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" intensity={set ? 60 : 59} blurReductionFactor={deep ? 1.1 : 1.6} tint="dark" style={[StyleSheet.absoluteFill, shape, { overflow: 'hidden' }]} /> : null}
    <View style={[StyleSheet.absoluteFill, live ? frost : frostSolid, deep && live ? { backgroundColor: 'rgba(16,14,27,0.46)' } : null, shape]} /></View>;
}

/** The tabs, and the row of buttons a page puts above them. */
export const BAR = 62, ROW = 48, BAR_SIDE = 10;
/** Room to leave at the bottom of a page so that its last line can scroll clear of the floating bar. */
export function useBar(row = true) { const { bottom } = useSafeAreaInsets(); const gap = Math.max(bottom, 10) + 4; return { gap, room: gap + BAR + (row ? ROW + 6 : 0) + 18 }; }

const light = (x: number, y: number, size: number, rgb: string, a: number) => `radial-gradient(circle ${Math.round(size)}px at ${x}% ${y}%, rgba(${rgb},${a}) 0%, rgba(${rgb},${(a * 0.45).toFixed(3)}) 45%, rgba(${rgb},0) 100%)`;
/** The soft violet, pink and blue light behind pages that have no card of their own. */
export const Aura = React.memo(function Aura({ top = 0 }: { top?: number }) {
  const { width: w } = useWindowDimensions();
  // Four big gradients are drawn once into a picture, then reused every frame
  return <View pointerEvents="none" renderToHardwareTextureAndroid style={[StyleSheet.absoluteFill, { top: -top, backgroundColor: C.bg, backgroundImage: [light(8, 12, w * 0.95, '141,107,255', 0.42), light(96, 24, w * 0.8, '56,191,224', 0.27), light(28, 40, w * 0.8, '240,107,174', 0.22), light(92, 82, w * 0.85, '110,85,224', 0.26)].join(', ') }]} />;
});

type Pic = { lang: Lang; serieId: string | null; setId: string; num: string };
export const Depth = createContext(0); const SetGlow = createContext<(depth: number, card: Pic | null) => void>(() => {});
export const PageDepth = Depth.Provider;
/** Lights the page with this card's own picture. */
export function useGlow(card: Pic | null | undefined) {
  const depth = useContext(Depth), set = useContext(SetGlow); const key = card ? `${card.lang}/${card.setId}/${card.num}` : '';
  useEffect(() => { if (card) set(depth, card); }, [depth, key]);
  useEffect(() => () => set(depth, null), [depth]);
}
/** The page behind the glass. `top` is how many pages are open over the tabs. With `keep`, the page below lends its light until this one has its own. */
export function Stage({ top, keep, children }: { top: number; keep?: boolean; children: React.ReactNode }) {
  const [glows, setGlows] = useState<Record<number, Pic | null>>({}); const [set] = useState(() => (d: number, card: Pic | null) => setGlows((g) => ({ ...g, [d]: card })));
  const card = top ? glows[top] ?? (keep ? glows[top - 1] : null) : null; const uri = card ? imageUrl(card, 'low') : null;
  return <SetGlow.Provider value={set}><BlurTargetView ref={page} style={{ flex: 1, backgroundColor: C.bg }}>{uri ? <Glow uri={uri} /> : <Aura />}{children}</BlurTargetView></SetGlow.Provider>;
}
function Glow({ uri }: { uri: string }) {
  const { width, height } = useWindowDimensions();
  // Blurring mixes a card's colours towards grey, so they are strengthened again
  // Blurred once when it loads, so it costs nothing while scrolling
  return <View pointerEvents="none" renderToHardwareTextureAndroid style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: C.bg }]}>
    <Image accessible={false} source={{ uri }} blurRadius={22} transition={320} cachePolicy="disk" contentFit="cover" style={{ position: 'absolute', left: -width * 0.3, top: -height * 0.12, width: width * 1.6, height: height * 0.95, opacity: 0.9, filter: [{ saturate: 1.45 }] }} />
    <View style={[StyleSheet.absoluteFill, { backgroundImage: 'linear-gradient(180deg, rgba(8,8,14,0.64) 0%, rgba(8,8,14,0.48) 26%, rgba(8,8,14,0.56) 50%, rgba(10,10,16,0.97) 82%, rgba(10,10,16,1) 100%)' }]} /></View>;
}

/** A thin line of foil along the top edge of a page's main panel. */
export const FoilEdge = () => <View pointerEvents="none" style={{ position: 'absolute', left: 22, right: 22, top: -1, height: 1.5, backgroundImage: 'linear-gradient(90deg, rgba(255,158,207,0) 0%, #FF9ECF 22%, #B9A4FF 50%, #7FE3F5 78%, rgba(127,227,245,0) 100%)' }} />;
export const foil: ViewStyle = { backgroundColor: C.accent, backgroundImage: FOIL, borderColor: 'transparent' };

/** A glass title that a list slides under. The page's buttons are at the bottom. The list goes inside `children` and leaves `head` of room at its top. */
export function UnderGlass({ title, right, head, setHead, children }: { title: string; right?: React.ReactNode; head: number; setHead: (h: number) => void; children: React.ReactNode }) {
  const ins = useSafeAreaInsets(); const [target] = useState<Ref>(() => createRef());
  return <View style={{ flex: 1 }}>
    <BlurTargetView ref={target} style={{ flex: 1 }}><Aura top={ins.top} />{children}</BlurTargetView>
    <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); if (h && h !== head) setHead(h); }} style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingBottom: 6 }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: -1, right: -1, top: -ins.top - 1, bottom: 0 }}><Frost target={target} shape={{ borderBottomLeftRadius: 26, borderBottomRightRadius: 26 }} /></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingLeft: 16, paddingRight: 16, gap: 8 }}><Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, color: C.text, fontSize: 24, fontWeight: '700' }}>{title}</Text>{right}</View></View></View>;
}
