import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture, type PanGestureConfig, type TapGestureConfig } from 'react-native-gesture-handler';
import Svg, { Circle, Path } from 'react-native-svg';
import { averagePaid, draw, localDay, matching, nearest, percent, rangesFor, startOf, type Point, type RangeKey, type Series } from '../core/graph';
import { money } from '../core/money';
import { CONDITION_NAMES, type Item, type Lot } from '../core/types';
import { listChecks, priceHistory, today } from '../db/binder';
import { useStore } from '../store';
import { foil } from './glass';
import { C, Dim, H, T } from './kit';
import { glass, pill } from './theme';
import { PagerPan } from './pager';
import { niceDate, SOURCE } from './shared';

const HEIGHT = 170;
type Data = { series: Series | null; source: string | null; dots: Point[]; other: boolean };

/** How one card's price has moved: the market price, the prices the user found, and what they paid. */
export function PriceGraph({ item: i, lots, width }: { item: Item; lots: Lot[]; width: number }) {
  const st = useStore(); const prefer = st.settings.prefer; const [data, setData] = useState<Data | null>(null); const [pick, setPick] = useState<RangeKey>('3M');
  useEffect(() => {
    let live = true;
    void (async () => {
      const found = matching((await listChecks(st.user, i.cardId, i.lang, i.variantKey)).filter((c) => c.source !== 'justtcg'), i); let series: Series | null = null, source: string | null = null;
      // Market prices are for raw cards, so a graded card's graph has only the prices looked up for its grade
      if (!i.grader) for (const s of [...new Set([i.priceBasis === 'market' ? i.priceSource : null, prefer, 'tcgplayer', 'cardmarket'])]) {
        const h = s ? await priceHistory(st.user, i.cardId, i.lang, i.variantKey, s) : []; if (!h.length) continue;
        const currency = h[h.length - 1].currency; source = s; series = { kind: 'market', currency, points: h.filter((p) => p.currency === currency).map((p) => ({ day: p.day, v: p.amount })) }; break;
      }
      const currency = series?.currency ?? found[found.length - 1]?.currency; const dots = found.filter((c) => c.currency === currency).map((c) => ({ day: localDay(c.checkedAt), v: c.amount }));
      if (!series && dots.length) series = { kind: 'found', currency: currency!, points: [...new Map(dots.map((d) => [d.day, d])).values()] };
      if (live) setData({ series, source, dots, other: dots.length < found.length });
    })().catch(() => {});
    return () => { live = false; };
  }, [st.user, prefer, i, st.checking]);
  if (!data) return null;
  const { series } = data;
  return <View style={{ ...glass, borderRadius: 22, padding: 16, gap: 10 }}>
    {series && series.points.length > 1 ? <Lines data={data} series={series} lots={lots} width={width - 34} pick={pick} setPick={setPick} />
      : <><H>Price history</H>{series ? <Svg width={width - 34} height={40}><Path d={`M9 20H${width - 41}`} stroke={C.line} strokeWidth={2} strokeDasharray="3 7" strokeLinecap="round" /><Circle cx={9} cy={20} r={5} fill={series.kind === 'market' ? C.up : C.accent} /></Svg> : null}
        <T style={{ fontWeight: '600' }}>{!series ? 'No prices saved yet' : series.kind === 'market' ? `Tracking since ${niceDate(series.points[0].day)}` : `One price found, ${niceDate(series.points[0].day)}`}</T>
        <Dim>{series?.kind === 'market' ? `${money(series.points[0].v, series.currency)} is the first price saved. The line starts with the next day's price.`
          : series ? 'The graph starts when you save a price on another day.'
          : i.grader ? `Market prices are for raw cards. Prices you look up for ${i.grader} ${i.grade} will show here.` : `No market price has been saved for this printing. ${CONDITION_NAMES[i.condition]} prices you look up will show here.`}</Dim></>}
  </View>;
}

function Lines({ data, series, lots, width, pick, setPick }: { data: Data; series: Series; lots: Lot[]; width: number; pick: RangeKey; setPick: (r: RangeKey) => void }) {
  const { points, currency, kind } = series; const market = kind === 'market'; const color = market ? C.up : C.accent;
  const first = points[0].day, last = points[points.length - 1].day; const ranges = rangesFor(points.map((p) => p.day));
  // Until the history is long enough for the chosen range, everything there is gets shown
  const range = ranges.includes(pick) ? pick : 'All'; const from = startOf(range, first, last); const paid = useMemo(() => averagePaid(lots, currency), [lots, currency]);
  const [held, setHeld] = useState<number | null>(null);
  const shown = useMemo(() => points.filter((p) => p.day >= from), [points, from]);
  const d = useMemo(() => draw(shown, data.dots.filter((p) => (market ? p.day >= from : false)), paid?.v ?? null, width, HEIGHT), [shown, data.dots, from, market, paid, width]);
  useEffect(() => setHeld(null), [shown]);
  // Sideways reads the graph instead of changing cards, up and down still scrolls the page
  const swipe = useContext(PagerPan);
  const drag = useMemo<PanGestureConfig>(() => { const show = (e: { x: number }) => setHeld(nearest(d.line, e.x)); return { runOnJS: true, block: swipe ?? undefined, activeOffsetX: [-8, 8], failOffsetY: [-12, 12], onActivate: show, onUpdate: show, onDeactivate: () => setHeld(null) }; }, [d, swipe]);
  const pan = usePanGesture(drag);
  const touch = useMemo<TapGestureConfig>(() => ({ runOnJS: true, onActivate: (e) => { const n = nearest(d.line, e.x); setHeld((h) => (h === n ? null : n)); } }), [d]);
  const tap = useTapGesture(touch);
  const all = useSimultaneousGestures(pan, tap);
  const path = useMemo(() => d.line.map((p, n) => `${n ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' '), [d]);

  const a = shown[0], b = shown[shown.length - 1]; const on = held !== null && held < d.line.length ? d.line[held] : null; const end = d.line[d.line.length - 1];
  const diff = Math.round((b.v - a.v) * 100) / 100; const moved = diff === 0 ? 'No change' : `${diff > 0 ? 'Up' : 'Down'} ${money(Math.abs(diff), currency)} (${percent(a.v, b.v)})`;
  const until = [b.day, ...(market ? data.dots.map((p) => p.day) : [])].sort().pop()!; const ends = until === today() ? 'Today' : niceDate(until);
  return <>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 12 }}><H>Price history</H>
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'flex-end' }}><T style={{ fontWeight: '700', color: on || !diff ? C.text : diff > 0 ? C.up : C.down }}>{on ? money(on.v, currency) : moved}</T><Dim>{on ? niceDate(on.day) : `since ${niceDate(a.day)}`}</Dim></View></View>
    <GestureDetector gesture={all}><View collapsable={false} accessible accessibilityRole="image" accessibilityLabel={`Price graph. ${moved} since ${niceDate(a.day)}. ${money(a.v, currency)} then, ${money(b.v, currency)} at the last check.`} style={{ width, height: HEIGHT }}>
      <Svg width={width} height={HEIGHT}>
        <Path d={`${path} L${end.x.toFixed(1)} ${HEIGHT} L${d.line[0].x.toFixed(1)} ${HEIGHT} Z`} fill={color} opacity={0.13} />
        {d.paidY !== null ? <Path d={`M9 ${d.paidY.toFixed(1)}H${width - 9}`} stroke={C.text} strokeWidth={1.5} strokeDasharray="3 5" opacity={0.75} /> : null}
        <Path d={path} stroke={color} strokeWidth={9} opacity={0.16} fill="none" strokeLinejoin="round" />
        <Path d={path} stroke={color} strokeWidth={2.4} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        {(market ? d.dots : d.line).map((p, n) => <Circle key={n} cx={p.x} cy={p.y} r={5.5} fill={C.accent} stroke={C.solid} strokeWidth={2} />)}
        {on ? <Path d={`M${on.x.toFixed(1)} 0V${HEIGHT}`} stroke={C.text} strokeWidth={1.2} opacity={0.6} /> : null}
        {on || market ? <Circle cx={(on ?? end).x} cy={(on ?? end).y} r={5} fill={on ? C.text : color} stroke={C.solid} strokeWidth={2} /> : null}
      </Svg></View></GestureDetector>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Dim>{niceDate(shown[0].day)}</Dim><Dim>{ends}</Dim></View>
    {ranges.length ? <View style={{ flexDirection: 'row', gap: 6 }}>{ranges.map((r) => <Pressable key={r} accessibilityRole="button" accessibilityLabel={`Show ${r === 'All' ? 'all prices' : r}`} accessibilityState={{ selected: r === range }} onPress={() => setPick(r)} style={({ pressed }) => [{ flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }, pill, r === range && foil, pressed && { opacity: 0.75 }]}><T style={{ fontSize: 14, fontWeight: '700', color: r === range ? C.onAccent : C.text }}>{r}</T></Pressable>)}</View> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 }}>
      {market ? <Key mark={<View style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: color }} />} text={`${SOURCE[data.source!]} market`} /> : null}
      {!market || d.dots.length ? <Key mark={<View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: C.accent }} />} text="Prices you found" /> : null}
      {paid ? <Key mark={d.paidOff ? null : <View style={{ flexDirection: 'row', gap: 3 }}>{[0, 1, 2].map((n) => <View key={n} style={{ width: 3, height: 2, backgroundColor: C.text }} />)}</View>} text={`You paid ${money(paid.v, currency)}${paid.same ? '' : ' on average'}${d.paidOff ? `, ${d.paidOff} this graph` : ''}`} /> : null}
    </View>
    {data.other ? <Dim>Prices you found in another currency aren't on this graph.</Dim> : null}
  </>;
}
const Key = ({ mark, text }: { mark: React.ReactNode; text: string }) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{mark}<Dim>{text}</Dim></View>;
