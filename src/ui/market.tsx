import React, { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { money } from '../core/money';
import type { CatalogCard } from '../core/types';
import type { Market } from '../services/market';
import { C, Icon } from './kit';

export const useMarketState = <T,>(m: Market, read: () => T) => useSyncExternalStore(m.listen, read);

/** What a card's tag says. null while its price isn't here yet, or prices are off. */
export function usePriceText(id: string, market: Market) {
  const on = useMarketState(market, () => market.on), p = useMarketState(market, () => market.price(id)), lost = useMarketState(market, () => market.lost);
  return !on ? null : p ? `${p.from ? 'from ' : ''}${money(p.amount, p.currency)}` : p === null ? 'No price' : lost ? '–' : null;
}
/** Asks for the prices of the cards on screen, and the next few. Give what it returns to the list. */
export function useSeen(market: Market, list: CatalogCard[], ahead: number) {
  const all = useRef(list); all.current = list; const seen = useRef<string[]>([]);
  const ask = useCallback(() => { const l = all.current, here = l.filter((c) => seen.current.includes(c.id)); const at = here.length ? l.indexOf(here[here.length - 1]) + 1 : 0; market.want([...here, ...l.slice(at, at + ahead)].map((c) => c.id)); }, [market, ahead]);
  const now = useRef(ask); now.current = ask; const onSeen = useRef(({ viewableItems: v }: { viewableItems: { item: CatalogCard }[] }) => { seen.current = v.map((i) => i.item.id); now.current(); }).current;
  useEffect(() => { market.turn(true); return () => market.turn(false); }, [market]);
  // Waits for a pause in typing, so a half-typed name asks for nothing
  useEffect(() => { const t = setTimeout(() => now.current(), 350); return () => clearTimeout(t); }, [market, list]);
  return onSeen;
}

/** The price tag on a card. It always opens the price panel, and shows the market price once prices are on. */
export const PriceTag = React.memo(function PriceTag({ card, market, onPress, style }: { card: CatalogCard; market: Market; onPress: (c: CatalogCard) => void; style?: object }) {
  const on = useMarketState(market, () => market.on), text = usePriceText(card.id, market);
  return <Pressable accessibilityRole="button" accessibilityLabel={`Prices for ${card.name} ${card.num}${text && text !== '–' ? `, ${text}` : ''}`} onPress={() => onPress(card)} hitSlop={3} style={({ pressed }) => [x.tag, text ? { paddingHorizontal: 9 } : null, style, pressed && { opacity: 0.7 }]}>
    {text ? <Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={x.t}>{text}</Text> : on ? <ActivityIndicator size="small" color={C.dim} /> : <Icon name="pricetag-outline" size={18} />}</Pressable>;
});
const x = StyleSheet.create({ tag: { minWidth: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,17,31,0.94)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)' }, t: { color: C.text, fontSize: 13, fontWeight: '700' } });
