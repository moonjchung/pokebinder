import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { money } from '../core/money';
import type { CatalogCard, Wish } from '../core/types';
import { reached } from '../core/wish';
import type { Market } from '../services/market';
import { C, CardImage, Icon } from './kit';
import { PriceTag, usePriceText } from './market';
import { cardNo } from './shared';

/** Three cards across on a phone, more on a wide screen. */
export const columns = (width: number) => { const cols = Math.max(3, Math.floor(width / 150)); return { cols, w: Math.floor((width - 32 - (cols - 1) * 10) / cols) }; };
export const tileRow = { gap: 10, paddingHorizontal: 16 } as const;
const Line = ({ children, style, lines = 1 }: { children: React.ReactNode; style?: object; lines?: number }) => <Text maxFontSizeMultiplier={1.15} numberOfLines={lines} style={[x.line, style]}>{children}</Text>;

/** Name, number, set and price on a dark fade over the card. Tapping it opens the prices, like the price tag does. */
function Words({ card, market, onPress }: { card: CatalogCard; market: Market; onPress: (c: CatalogCard) => void }) {
  const text = usePriceText(card.id, market);
  return <Pressable accessibilityRole="button" accessibilityLabel={`Prices for ${card.name} ${card.num}${text && text !== '–' ? `, ${text}` : ''}`} onPress={() => onPress(card)} style={({ pressed }) => [x.fade, pressed && { opacity: 0.8 }]}>
    <Line lines={2} style={x.name}>{(card.lang === 'ja' && card.nameEn) || card.name}</Line><Line>{cardNo(card)} {card.setName}</Line><Line style={x.price}>{text ?? '…'}</Line></Pressable>;
}
/** A search result in the grid. The buttons sit beside the card's own button, not inside it, so a screen reader finds each. */
export const SearchTile = React.memo(function SearchTile({ card, w, own, words, market, open, prices, add }: { card: CatalogCard; w: number; own: number; words: boolean; market: Market; open: (c: CatalogCard) => void; prices: (c: CatalogCard) => void; add: (c: CatalogCard) => void }) {
  return <View style={{ width: w }}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${card.name}${card.lang === 'ja' && card.nameEn ? `, ${card.nameEn}` : ''}, ${card.setName}, ${cardNo(card)}${own ? `, own ${own}` : ''}`} onPress={() => open(card)} style={({ pressed }) => pressed && { opacity: 0.75 }}><CardImage card={card} width={w} /></Pressable>
    {own ? <View pointerEvents="none" style={x.own}><Line style={{ color: C.up, fontWeight: '700' }}>Own {own}</Line></View> : null}
    {words ? <Words card={card} market={market} onPress={prices} /> : <PriceTag card={card} market={market} onPress={prices} style={[x.corner, { maxWidth: w - 10 }]} />}
    <Pressable accessibilityRole="button" accessibilityLabel={`Add ${card.name}`} hitSlop={2} onPress={() => add(card)} style={({ pressed }) => [x.top, { backgroundColor: C.accent }, pressed && { opacity: 0.75 }]}><Icon name="add" size={24} color={C.onAccent} /></Pressable>
  </View>;
});

/** A wished-for card in the grid. Its price turns green once it is at or under the target. */
export const WishTile = React.memo(function WishTile({ wish, w, words, open, remove }: { wish: Wish; w: number; words: boolean; open: (x: Wish) => void; remove: (x: Wish) => void }) {
  const hit = reached(wish), price = money(wish.price, wish.priceCurrency), goal = wish.target === null ? null : `${hit ? 'At your' : 'Waiting for'} ${money(wish.target, wish.currency).replace(/\.00$/, '')}`;
  return <View style={{ width: w }}>
    <Pressable accessibilityRole="button" accessibilityLabel={[wish.name, wish.variantLabel, price, goal].filter(Boolean).join(', ')} onPress={() => open(wish)} style={({ pressed }) => pressed && { opacity: 0.75 }}><CardImage card={wish} width={w} />
      {words ? <View style={x.fade}><Line lines={2} style={x.name}>{wish.name}</Line><Line style={x.price}>{price}</Line><Line style={hit ? { color: C.up, fontWeight: '700' } : undefined}>{goal ?? 'No target'}</Line></View>
        : <View style={[x.pill, x.corner, { maxWidth: w - 10 }, hit && { borderColor: C.up }]}><Line style={[x.tag, hit && { color: C.up }]}>{price}</Line></View>}</Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${wish.name}`} hitSlop={2} onPress={() => remove(wish)} style={({ pressed }) => [x.top, x.dark, pressed && { opacity: 0.75 }]}><Icon name="heart" size={20} color={C.down} /></Pressable>
  </View>;
});

/** What the two choices in Settings look like. */
export const Sample = ({ words }: { words?: boolean }) => <View importantForAccessibility="no-hide-descendants" style={x.card}><View style={x.art}><View style={x.sun} /></View>
  {words ? <View style={[x.fade, { paddingTop: 20 }]}><Line style={[x.name, { fontSize: 11, lineHeight: 14 }]}>Heracross</Line><Line style={{ fontSize: 10, lineHeight: 13 }}>3/101</Line><Line style={[x.price, { fontSize: 12, lineHeight: 15 }]}>$5.05</Line></View> : <View style={[x.pill, x.corner, { height: 26, paddingHorizontal: 9 }]}><Line style={[x.tag, { fontSize: 12 }]}>$5.05</Line></View>}</View>;

const dark = 'rgba(20,17,31,0.94)', edge = 'rgba(255,255,255,0.32)';
const x = StyleSheet.create({
  line: { color: '#D6D4E4', fontSize: 12, lineHeight: 16 }, name: { color: C.text, fontSize: 13, fontWeight: '700' }, price: { color: C.text, fontSize: 15, lineHeight: 19, fontWeight: '800' }, tag: { color: C.text, fontSize: 13, fontWeight: '700' },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 26, paddingHorizontal: 8, paddingBottom: 7, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, backgroundImage: 'linear-gradient(180deg, rgba(10,9,18,0) 0%, rgba(10,9,18,0.9) 28%, rgba(10,9,18,0.96) 100%)' } as object,
  own: { position: 'absolute', left: 5, top: 5, height: 24, borderRadius: 12, paddingHorizontal: 8, justifyContent: 'center', backgroundColor: dark }, top: { position: 'absolute', right: 4, top: 4, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dark: { backgroundColor: dark, borderWidth: 1, borderColor: edge }, corner: { position: 'absolute', right: 5, bottom: 5 }, pill: { height: 34, borderRadius: 17, paddingHorizontal: 11, justifyContent: 'center', backgroundColor: dark, borderWidth: 1, borderColor: edge },
  card: { width: 92, height: 128, borderRadius: 6, overflow: 'hidden', backgroundColor: '#4A6FA8', borderWidth: 4, borderColor: '#D9C24F' }, art: { height: 54, margin: 5, marginTop: 12, backgroundColor: '#DCEBF7', alignItems: 'center', justifyContent: 'center' }, sun: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFF6B0' },
});
