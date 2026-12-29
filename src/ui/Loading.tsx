import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import * as SplashScreen from 'expo-splash-screen';
import app from '../../app.json';
import { BINDER } from './art';
import { Aura } from './glass';
import { C, FOIL } from './theme';

// Android's own launch picture is 160 wide for a drawing 340 wide, in the middle of the screen
const START = 160 / 340;

/** The page shown while the app opens and prices update. It fades away once `leaving` is set. */
export function Loading({ ready, leaving, progress, onSkip }: { ready: boolean; leaving: boolean; progress: { done: number; total: number } | null; onSkip: () => void }) {
  const { height } = useWindowDimensions();
  const [gone, setGone] = useState(false); const [box, setBox] = useState<{ all?: number; art?: number }>({});
  const move = useRef(new Animated.Value(0)).current; const fade = useRef(new Animated.Value(1)).current; const fill = useRef(new Animated.Value(0.06)).current;
  const calm = useRef(false); const placed = box.all !== undefined && box.art !== undefined;
  const h = Math.min(340, height * 0.4); const w = (h * 300) / 340;
  useEffect(() => {
    if (!placed) return;
    // Two frames, so the binder is really on screen before Android's picture of it goes away
    requestAnimationFrame(() => requestAnimationFrame(() => SplashScreen.hide()));
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((r) => { calm.current = r; Animated.timing(move, { toValue: 1, delay: r ? 0 : 80, duration: r ? 0 : 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); });
  }, [placed, move]);
  useEffect(() => { if (leaving) Animated.timing(fade, { toValue: 0, duration: calm.current ? 0 : 250, useNativeDriver: true }).start(() => setGone(true)); }, [leaving, fade]);
  const part = ready && !progress ? 1 : progress?.total ? progress.done / progress.total : 0.06;
  useEffect(() => { Animated.timing(fill, { toValue: Math.max(0.06, part), duration: 200, useNativeDriver: false }).start(); }, [part, fill]);
  if (gone) return null;
  const text = progress?.total ? `Updating prices, ${progress.done} of ${progress.total}` : 'Loading your cards…';
  // Until the page has measured itself, a close guess keeps the binder where Android drew it
  const from = placed ? box.all! / 2 - box.art! : height / 2 - (height * 0.18 + 85 + h / 2);
  return (
    <Animated.View pointerEvents={leaving ? 'none' : 'auto'} accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, opacity: fade }]} onLayout={(e) => { const all = e.nativeEvent.layout.height; setBox((b) => ({ ...b, all })); }}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: move }]}><Aura /></Animated.View>
      <Pressable accessibilityRole="button" accessibilityLabel={ready ? 'Skip and open the app' : 'Opening the app'} disabled={!ready} onPress={onSkip} style={[x.page, { paddingTop: height * 0.114 }]}>
        <Animated.View style={{ opacity: move, alignItems: 'center' }}><Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={x.name}>PokéBinder</Text><Text maxFontSizeMultiplier={1.3} style={x.line}>Your collection, in pockets</Text></Animated.View>
        <Animated.View onLayout={(e) => { const l = e.nativeEvent.layout; setBox((b) => ({ ...b, art: l.y + l.height / 2 })); }} style={{ marginTop: height * 0.066, width: w, height: h, transform: [{ translateY: move.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }, { scale: move.interpolate({ inputRange: [0, 1], outputRange: [(START * 340) / h, 1] }) }] }}><SvgXml xml={BINDER} width={w} height={h} /></Animated.View>
        <Animated.View style={{ opacity: move, marginTop: 'auto', alignItems: 'center' }}>
          <View style={x.track}><Animated.View style={{ height: '100%', backgroundColor: C.accent, backgroundImage: FOIL, borderRadius: 5, width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} /></View>
          <Text accessibilityLiveRegion="none" maxFontSizeMultiplier={1.4} style={x.text}>{text}</Text>
          <Text maxFontSizeMultiplier={1.4} style={x.small}>{progress?.total ? 'Tap to skip' : `v${app.expo.version}`}</Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
const x = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', paddingHorizontal: 24, paddingBottom: 56 },
  name: { fontFamily: 'Fredoka', fontWeight: '700', fontSize: 48, lineHeight: 56, color: C.text }, line: { fontFamily: 'Fredoka', fontWeight: '500', fontSize: 17, marginTop: 8, color: C.accent },
  track: { width: 220, height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'hidden' },
  text: { fontFamily: 'Fredoka', fontWeight: '500', fontSize: 17, marginTop: 18, color: C.text }, small: { fontFamily: 'Fredoka', fontWeight: '500', fontSize: 14, marginTop: 24, color: C.dim },
});
