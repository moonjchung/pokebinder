import type { RawVariant, Variant } from './types';

const TYPE: Record<string, string> = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse Holo', metal: 'Metal', lenticular: 'Lenticular' };
const WORD: Record<string, string> = {
  '1st-edition': '1st Edition', 'w-promo': 'W Promo', pokeball: 'Poké Ball', masterball: 'Master Ball', greatball: 'Great Ball', ultraball: 'Ultra Ball',
  loveball: 'Love Ball', friendball: 'Friend Ball', quickball: 'Quick Ball', duskball: 'Dusk Ball', '1999-2000-copyright': '1999-2000 Copyright', 'no-e-reader': 'No e-Reader',
};
const title = (s: string) => WORD[s] ?? s.split(/[-_ ]+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

/** Stable ID made of the printing's own attributes, so TCGdex renumbering cannot orphan a saved card. */
export function variantKey(v: RawVariant): string {
  return [v.t, v.sub ?? '', v.size ?? '', [...(v.st ?? [])].map((s) => s.toLowerCase()).sort().join('+'), v.f ?? ''].join('|').replace(/\|+$/, '');
}

export function variantLabel(v: RawVariant): string {
  const base = v.f ? `${title(v.f)} ${TYPE[v.t] ?? title(v.t)}` : TYPE[v.t] ?? title(v.t);
  return [...(v.st ?? []).map((s) => title(s.toLowerCase())), v.sub ? title(v.sub) : '', v.size ? title(v.size) : '', base].filter(Boolean).join(' ');
}

export function toVariants(raw: RawVariant[]): Variant[] {
  const seen = new Map<string, Variant>();
  for (const v of raw) {
    const key = variantKey(v);
    if (!seen.has(key)) seen.set(key, { ...v, key, label: variantLabel(v) });
  }
  return [...seen.values()];
}

/** Offered when the catalog does not list printings. The user has to pick one. */
export const GENERIC_VARIANTS: Variant[] = toVariants([{ t: 'normal' }, { t: 'holo' }, { t: 'reverse' }, { t: 'normal', st: ['1st-edition'] }, { t: 'holo', st: ['1st-edition'] }]);

/** Finds a chosen printing, including one picked from the standard list that the catalog does not mention. */
export const findVariant = (options: Variant[], key: string | null) => options.find((v) => v.key === key) ?? GENERIC_VARIANTS.find((v) => v.key === key) ?? null;

export const UNKNOWN_VARIANT = { key: 'unknown', label: 'Printing not set' };

export type Foil = 'holo' | 'reverse' | null;
/** Which parts of a printing shine. An unknown printing gets none, because that would be a guess. */
export const foilOf = (key: string): Foil => { const t = key.split('|')[0]; return t === 'holo' || t === 'reverse' ? t : null; };

/** TCGdex writes this one with a space on some Japanese cards. Saved keys keep whatever spelling they had. */
const first = (s: string) => /^1st[- ]edition$/i.test(s);
export const isFirstEdition = (v: RawVariant) => (v.st ?? []).some(first);
/** How many unusual traits a printing has. 0 is the ordinary version. */
export const oddity = (v: RawVariant) =>
  (v.f ? 1 : 0) + (v.size && v.size !== 'standard' ? 1 : 0) + (v.sub && v.sub !== 'unlimited' ? 1 : 0) + (v.st ?? []).filter((s) => !first(s)).length;

/** Team Rocket Returns to Power Keepers: every reverse holo carries the set's logo, and the catalog lists some of them as normal or holo with a stamp. */
const LOGO_REVERSES = /^ex(7|8|9|1[0-6])$/;
/** What shops call a printing. In those sets the logo-stamped card is simply the reverse holo. Everywhere else a stamp stays a stamp. */
export const asSold = <V extends RawVariant>(setId: string | undefined, v: V): RawVariant =>
  LOGO_REVERSES.test(setId ?? '') && v.st?.length === 1 && v.st[0] === 'set-logo' && !v.f && !v.sub && (!v.size || v.size === 'standard') ? { t: 'reverse' } : v;

/** The TCGplayer number that an ordinary printing of a card is sold under. */
export const ordinaryListing = (vs: RawVariant[]): number | null => vs.find((v) => v.tp && oddity(v) === 0)?.tp ?? null;

/** Maps IDs saved by the earlier prototypes (TCGplayer keys and card-level names) to current keys. */
export function legacyVariantKey(old: string): string | null {
  const map: Record<string, string> = {
    normal: 'normal', holofoil: 'holo', reverseholofoil: 'reverse', '1steditionholofoil': 'holo|||1st-edition', '1steditionnormal': 'normal|||1st-edition',
    '1stedition': 'normal|||1st-edition', unlimitedholofoil: 'holo|unlimited', unlimitednormal: 'normal|unlimited', unlimited: 'normal|unlimited', wpromo: 'normal|||w-promo',
    pokeballreverseholofoil: 'reverse||||pokeball', masterballreverseholofoil: 'reverse||||masterball',
  };
  return map[old.toLowerCase().replace(/[^a-z0-9]/g, '')] ?? null;
}
