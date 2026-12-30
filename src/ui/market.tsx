import React, { useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { money } from '../core/money';
import type { CatalogCard } from '../core/types';
import type { Market } from '../services/market';
import { C, Icon } from './kit';

export const useMarketState = <T,>(m: Market, read: () => T) => useSyncExternalStore(m.listen, read);

/** The price tag on a card. It always opens the price panel, and shows the market price once prices are on. */
export const PriceTag = React.memo(function PriceTag({ card, market, onPress, style }: { card: CatalogCard; market: Market; onPress: (c: CatalogCard) => void; style?: object }) {
  const on = useMarketState(market, () => market.on), p = useMarketState(market, () => market.price(card.id)), lost = useMarketState(market, () => market.lost);
  const text = !on ? null : p ? `${p.from ? 'from ' : ''}${money(p.amount, p.currency)}` : p === null ? 'No price' : lost ? '–' : null;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Prices for ${card.name} ${card.num}${text && text !== '–' ? `, ${text}` : ''}`} onPress={() => onPress(card)} hitSlop={3} style={({ pressed }) => [x.tag, text ? { paddingHorizontal: 9 } : null, style, pressed && { opacity: 0.7 }]}>
    {text ? <Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={x.t}>{text}</Text> : on ? <ActivityIndicator size="small" color={C.dim} /> : <Icon name="pricetag-outline" size={18} />}</Pressable>;
});
const x = StyleSheet.create({ tag: { minWidth: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,17,31,0.94)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)' }, t: { color: C.text, fontSize: 13, fontWeight: '700' } });
