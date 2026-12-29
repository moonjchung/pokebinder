import React, { createContext, useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture, type PanGesture, type PanGestureConfig } from 'react-native-gesture-handler';
import Animated, { useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { landing } from '../core/pager';

/** The page swipe, so that something inside a page (the price graph) can take sideways drags for itself. */
export const PagerPan = createContext<PanGesture | null>(null);
const SETTLE = { damping: 30, stiffness: 260, mass: 0.9, overshootClamping: true };

const say = (w: string, a: number, dx: number, v: number, c: boolean) => console.log(`SWIPE ${w} at=${a} dx=${Math.round(dx)} v=${Math.round(v)} cancel=${c}`);
/** Full-width pages in a row. Only the one on screen and its neighbours exist. Change `jump` when `index` moves for any reason but a swipe. */
export function Pager({ ids, index, jump, onIndex, render }: { ids: number[]; index: number; jump: number; onIndex: (n: number) => void; render: (id: number) => React.ReactNode }) {
  const { width: W } = useWindowDimensions(); const calm = useReducedMotion(); const count = ids.length;
  // The neighbours wait until the first page is up, so opening a card stays quick
  const [near, setNear] = useState(false); useEffect(() => { const t = setTimeout(() => setNear(true), 120); return () => clearTimeout(t); }, []);
  const x = useSharedValue(-index * W), at = useSharedValue(index), from = useSharedValue(0), moving = useSharedValue(false);
  // Not on every new index: a quick second swipe can already be ahead of it, and would be pulled back
  useEffect(() => { at.value = index; x.value = -index * W; }, [W, jump]);
  // Built once, not on every render: replacing it while a finger is down can lose that swipe
  const config = useMemo<PanGestureConfig>(() => ({
    enabled: count > 1, maxPointers: 1, activeOffsetX: [-14, 14], failOffsetY: [-14, 14],
    onBegin: () => { 'worklet'; scheduleOnRN(say, 'begin', at.value, 0, 0, false); },
    onFinalize: (e: any) => { 'worklet'; scheduleOnRN(say, 'final', at.value, e.translationX ?? 0, e.velocityX ?? 0, e.canceled); },
    onActivate: () => { 'worklet'; scheduleOnRN(say, 'active', at.value, 0, 0, false); from.value = x.value; moving.value = true; },
    onUpdate: (e) => {
      'worklet';
      const to = from.value + e.translationX, last = -(count - 1) * W;
      x.value = to > 0 ? to * 0.25 : to < last ? last + (to - last) * 0.25 : to;
    },
    onDeactivate: (e) => {
      'worklet';
      // Judged by how far the finger went, not by where the row is: it may still be sliding from the swipe before
      const next = e.canceled ? at.value : landing(at.value, count, e.translationX, e.velocityX, W);
      scheduleOnRN(say, 'end to ' + next, at.value, e.translationX, e.velocityX, e.canceled);
      if (next !== at.value) { at.value = next; scheduleOnRN(onIndex, next); }
      // Keep the finger's speed only when it already heads for the resting place
      const way = -next * W - x.value, speed = way * e.velocityX > 0 ? e.velocityX : 0;
      const rest = (done?: boolean) => { 'worklet'; if (done) moving.value = false; };
      x.value = calm ? withTiming(-next * W, { duration: 0 }, rest) : withSpring(-next * W, { ...SETTLE, velocity: speed }, rest);
    },
  }), [count, W, calm, onIndex]);
  const pan = usePanGesture(config);
  return <PagerPan.Provider value={pan}><GestureDetector gesture={pan}><View collapsable={false} style={{ flex: 1, overflow: 'hidden' }}>
    {ids.slice(Math.max(0, index - 1), index + 2).map((id) => { const n = ids.indexOf(id); const on = n === index;
      return on || near ? <Slot key={id} n={n} x={x} moving={moving} width={W} on={on}>{render(id)}</Slot> : null; })}
  </View></GestureDetector></PagerPan.Provider>;
}
/**
 * One page, moved into place by itself. Each covers just the screen: a single row as wide as every page together would be
 * enormous for the blur to handle, and Android only passes touches to what lies inside its parent.
 */
function Slot({ n, x, moving, width, on, children }: { n: number; x: SharedValue<number>; moving: SharedValue<boolean>; width: number; on: boolean; children: React.ReactNode }) {
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: n * width + x.value }] }), [n, width]);
  // While it slides, a page is one ready-made picture instead of a dozen see-through panels drawn again each frame
  const layer = useAnimatedProps(() => ({ renderToHardwareTextureAndroid: moving.value }));
  return <Animated.View animatedProps={layer} pointerEvents={on ? 'auto' : 'none'} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width }, place]}>{children}</Animated.View>;
}
