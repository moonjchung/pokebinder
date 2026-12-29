import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { GestureDetector, useExclusiveGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDecay, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import type { Lang } from '../core/types';
import { foilOf, type Foil } from '../core/variants';
import { imageUrl } from '../services/tcgdex';
import { useStore } from '../store';
import { C, CardImage, Dim, IconBtn, T } from './kit';

type Pic = { lang: Lang; serieId: string | null; setId: string; num: string; name: string };
export type Inspected = { card: Pic; label: string; foil: Foil; from: { x: number; y: number; width: number } | null };

const PILL = '#08070ED9';
const RATIO = 1.395, MAX_TILT = 32, MAX_ZOOM = 3, STEP = 2.2;
const SPRING = { damping: 14, stiffness: 130, mass: 0.9 };
const SETTLE = { damping: 24, stiffness: 180 };

/** Opens the inspect view from wherever the card's picture is on screen. */
export function useInspect(card: Pic, variantKey: string, label: string) {
  const { setInspecting } = useStore(); const ref = useRef<React.ComponentRef<typeof View>>(null);
  const inspect = useCallback(() => {
    const go = (from: Inspected['from']) => setInspecting({ card, label, foil: foilOf(variantKey), from });
    if (ref.current) ref.current.measureInWindow((x, y, width) => go(width ? { x, y, width } : null)); else go(null);
  }, [card, label, variantKey, setInspecting]);
  return { ref, inspect };
}
/** A card picture that opens up when tapped. */
export function InspectPicture({ card, variantKey, label, width, style }: { card: Pic; variantKey: string; label: string; width: number; style?: StyleProp<ViewStyle> }) {
  const { ref, inspect } = useInspect(card, variantKey, label);
  return <Pressable ref={ref} accessibilityRole="button" accessibilityLabel={`Inspect ${card.name}`} onPress={inspect} style={({ pressed }) => [{ width, alignSelf: 'flex-start' }, pressed && { opacity: 0.8 }, style]}><CardImage card={card} width={width} high /></Pressable>;
}

export function Inspect() {
  const { inspecting, setInspecting } = useStore();
  return inspecting ? <Stage key={inspecting.card.setId + inspecting.card.num} it={inspecting} onClose={() => setInspecting(null)} /> : null;
}

function Stage({ it, onClose }: { it: Inspected; onClose: () => void }) {
  const { width: W, height: H } = useWindowDimensions(); const inset = useSafeAreaInsets(); const calm = useReducedMotion();
  const w = Math.min(W - 48, (H - inset.top - inset.bottom - 200) / RATIO), h = w * RATIO;
  const [bad, setBad] = useState(false); const [loaded, setLoaded] = useState(false); const [zoomed, setZoomed] = useState(false); const closing = useRef(false);
  const high = imageUrl(it.card, 'high'), low = imageUrl(it.card, 'low');

  const open = useSharedValue(0); // 0 is where the picture was on the page, 1 is the middle of the screen
  const rx = useSharedValue(0), ry = useSharedValue(0), scale = useSharedValue(1), tx = useSharedValue(0), ty = useSharedValue(0);
  const fromX = it.from ? it.from.x + it.from.width / 2 - W / 2 : 0, fromY = it.from ? it.from.y + (it.from.width * RATIO) / 2 - H / 2 : 40, fromS = it.from ? it.from.width / w : 0.85;

  useEffect(() => {
    if (calm) { open.value = withTiming(1, { duration: 120 }); return; }
    open.value = withSpring(1, { damping: 20, stiffness: 150 });
    // A small swing on arrival shows that the card can be tilted
    ry.value = -24; ry.value = withSpring(0, { damping: 9, stiffness: 60 });
  }, []);
  const close = useCallback(() => {
    if (closing.current) return; closing.current = true;
    rx.value = withTiming(0, { duration: 160 }); ry.value = withTiming(0, { duration: 160 }); scale.value = withTiming(1, { duration: 200 }); tx.value = withTiming(0, { duration: 200 }); ty.value = withTiming(0, { duration: 200 });
    open.value = withTiming(0, { duration: calm ? 80 : 220, easing: Easing.inOut(Easing.cubic) }, () => { 'worklet'; scheduleOnRN(onClose); });
  }, [onClose, calm]);
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; }); return () => s.remove(); }, [close]);

  const limitX = (s: number) => { 'worklet'; return s <= 1 ? 0 : Math.max(0, (w * s - W) / 2) + 24; };
  const limitY = (s: number) => { 'worklet'; return s <= 1 ? 0 : Math.max(0, (h * s - H) / 2) + 60; };
  const clamp = (v: number, m: number) => { 'worklet'; return Math.min(m, Math.max(-m, v)); };
  /** Zooms to a level around a point on screen, or back to the whole card. */
  const zoomTo = (s: number, x: number, y: number) => {
    'worklet';
    const fx = x - W / 2, fy = y - H / 2, k = s / scale.value;
    scale.value = withSpring(s, SETTLE); rx.value = withSpring(0, SETTLE); ry.value = withSpring(0, SETTLE);
    tx.value = withSpring(s <= 1 ? 0 : clamp(fx - (fx - tx.value) * k, limitX(s)), SETTLE); ty.value = withSpring(s <= 1 ? 0 : clamp(fy - (fy - ty.value) * k, limitY(s)), SETTLE);
    scheduleOnRN(setZoomed, s > 1);
  };

  // One finger tilts the whole card. Once zoomed in, it moves around the card instead.
  const pan = usePanGesture({
    minDistance: 4,
    onUpdate: (e) => {
      'worklet';
      if (scale.value > 1.05) { const s = scale.value; tx.value = clamp(tx.value + e.changeX, limitX(s)); ty.value = clamp(ty.value + e.changeY, limitY(s)); return; }
      // Leans less and less near the limit, so it never stops with a bump
      const give = (v: number) => { 'worklet'; return 1 - Math.pow(Math.min(1, Math.abs(v) / MAX_TILT), 2); };
      const dy = e.changeX * 0.22, dx = -e.changeY * 0.18;
      ry.value = clamp(ry.value + dy * (dy * ry.value > 0 ? give(ry.value) : 1), MAX_TILT); rx.value = clamp(rx.value + dx * (dx * rx.value > 0 ? give(rx.value) : 1), MAX_TILT);
    },
    onDeactivate: (e) => {
      'worklet';
      rx.value = withSpring(0, SPRING); ry.value = withSpring(0, SPRING);
      const s = Math.min(MAX_ZOOM, scale.value); if (s <= 1.05 || e.canceled) return;
      tx.value = withDecay({ velocity: e.velocityX, clamp: [-limitX(s), limitX(s)] }); ty.value = withDecay({ velocity: e.velocityY, clamp: [-limitY(s), limitY(s)] });
    },
  });
  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      const s = Math.min(MAX_ZOOM * 1.25, Math.max(0.75, scale.value * e.scaleChange)), k = s / scale.value; const fx = e.focalX - W / 2, fy = e.focalY - H / 2;
      scale.value = s; tx.value = fx - (fx - tx.value) * k; ty.value = fy - (fy - ty.value) * k;
    },
    // Not onFinalize: that also runs for touches that never became a pinch, and would undo a double-tap
    onDeactivate: () => {
      'worklet';
      const s = scale.value < 1.1 ? 1 : Math.min(MAX_ZOOM, scale.value);
      scale.value = withSpring(s, SETTLE); tx.value = withSpring(clamp(tx.value, limitX(s)), SETTLE); ty.value = withSpring(clamp(ty.value, limitY(s)), SETTLE);
      scheduleOnRN(setZoomed, s > 1);
    },
  });
  const twice = useTapGesture({ numberOfTaps: 2, maxDelay: 260, onActivate: (e) => { 'worklet'; zoomTo(scale.value > 1.05 ? 1 : STEP, e.x, e.y); } });
  const once = useTapGesture({ onActivate: (e) => { 'worklet'; if (scale.value <= 1.05 && (Math.abs(e.x - W / 2) > w / 2 || Math.abs(e.y - H / 2) > h / 2)) scheduleOnRN(close); } });
  const all = useSimultaneousGestures(pan, pinch, useExclusiveGestures(twice, once));

  const back = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, open.value)) }));
  const body = useAnimatedStyle(() => {
    const o = open.value;
    return { transform: [{ perspective: 900 }, { translateX: tx.value + fromX * (1 - o) }, { translateY: ty.value + fromY * (1 - o) }, { scale: scale.value * (fromS + (1 - fromS) * o) }, { rotateX: `${rx.value}deg` }, { rotateY: `${ry.value}deg` }] };
  });
  const lean = () => { 'worklet'; return Math.min(1, Math.hypot(rx.value, ry.value) / 22); };
  const foil = useAnimatedStyle(() => ({ opacity: 0.22 + 0.58 * lean(), transform: [{ translateX: ((ry.value - rx.value * 0.6) / MAX_TILT) * w * 0.6 }] }));
  const glare = useAnimatedStyle(() => ({ opacity: 0.5 * lean(), transform: [{ translateX: (ry.value / MAX_TILT) * w * 1.1 }, { translateY: (-rx.value / MAX_TILT) * h * 0.4 }] }));

  return <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#08070E' }, back]} />
    <GestureDetector gesture={all}>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Animated.View accessible accessibilityLabel={`${it.card.name}, ${it.label}`} style={[{ width: w, height: h, borderRadius: w * 0.045, overflow: 'hidden', backgroundColor: C.raised }, body]}>
          {!high || bad ? <CardImage card={it.card} width={w} /> : <>
            {/* Full size, so zooming in shows every pixel there is */}
            <Image source={{ uri: high }} placeholder={low ? { uri: low } : undefined} placeholderContentFit="cover" allowDownscaling={false} contentFit="cover" cachePolicy="disk" style={{ width: w, height: h }} onLoad={() => setLoaded(true)} onError={() => setBad(true)} />
            {it.foil && loaded ? <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -w, top: 0, width: w * 3, height: h, mixBlendMode: 'overlay' }, foil]}><Rainbow w={w * 3} h={h} /></Animated.View> : null}
            {/* A reverse holo shines everywhere except its picture, so the picture is laid over the shine again */}
            {it.foil === 'reverse' && loaded ? <View pointerEvents="none" style={{ position: 'absolute', left: w * 0.075, top: h * 0.115, width: w * 0.85, height: h * 0.385, overflow: 'hidden' }}><Image source={{ uri: high }} allowDownscaling={false} contentFit="cover" cachePolicy="disk" style={{ position: 'absolute', left: -w * 0.075, top: -h * 0.115, width: w, height: h }} /></View> : null}
          </>}
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -w * 1.5, top: -h * 0.5, width: w * 4, height: h * 2 }, glare]}><Shine w={w * 4} h={h * 2} /></Animated.View>
        </Animated.View>
      </View>
    </GestureDetector>
    <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, top: inset.top, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8 }, back]}>
      <View pointerEvents="none" style={{ flex: 1, opacity: zoomed ? 0 : 1 }}><T lines={1} style={{ fontWeight: '700' }}>{it.card.name}</T><Dim lines={1}>{it.label}</Dim></View>
      <View style={{ flexDirection: 'row', borderRadius: 24, overflow: 'hidden', backgroundColor: zoomed ? PILL : undefined }}><IconBtn name={zoomed ? 'contract' : 'expand'} label={zoomed ? 'Show the whole card' : 'Zoom in'} onPress={() => zoomTo(zoomed ? 1 : STEP, W / 2, H / 2)} /><IconBtn name="close" label="Close" onPress={close} /></View>
    </Animated.View>
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 24, right: 24, bottom: inset.bottom + 24, alignItems: 'center' }, back]}><Dim style={{ textAlign: 'center', borderRadius: 18, overflow: 'hidden', paddingVertical: 7, paddingHorizontal: 16, backgroundColor: zoomed ? PILL : undefined, color: zoomed ? C.text : C.dim }}>{zoomed ? 'Drag to move around. Double-tap to go back.' : 'Drag to tilt. Pinch or double-tap to zoom.'}</Dim></Animated.View>
  </View>;
}

const HUES = ['#ff5f6d', '#ffc371', '#fdfc7a', '#6df7a0', '#5fd0ff', '#a78bff', '#ff7ad9'];
/** Slanted rainbow bands with bright gaps between them. An effect, not any card's real foil pattern. */
const Rainbow = React.memo(function Rainbow({ w, h }: { w: number; h: number }) {
  const bands = 4, stops: [number, string, number][] = [];
  for (let b = 0; b < bands; b++) HUES.forEach((c, i) => stops.push([(b + i / HUES.length) / bands, c, i % 2 ? 0.95 : 0.55]));
  return <Svg width={w} height={h}><Defs><LinearGradient id="foil" x1="0" y1="0" x2="1" y2="0.35">{stops.map(([o, c, a]) => <Stop key={o} offset={o} stopColor={c} stopOpacity={a} />)}</LinearGradient></Defs><Rect width={w} height={h} fill="url(#foil)" /></Svg>;
});
const Shine = React.memo(function Shine({ w, h }: { w: number; h: number }) {
  return <Svg width={w} height={h}><Defs><LinearGradient id="shine" x1="0" y1="0" x2="1" y2="0.25">{([[0.38, 0], [0.5, 0.75], [0.56, 0.75], [0.68, 0]] as const).map(([o, a]) => <Stop key={o} offset={o} stopColor="#fff" stopOpacity={a} />)}</LinearGradient></Defs><Rect width={w} height={h} fill="url(#shine)" /></Svg>;
});
