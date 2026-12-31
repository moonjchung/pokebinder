import type { CatalogCard } from './types';

/**
 * Finds a card in a JustTCG answer when its TCGplayer number isn't known.
 * Name, card number and set all have to match, and exactly one card may fit. Anything else is no match.
 */
type Card = Pick<CatalogCard, 'lang' | 'setId' | 'num' | 'name' | 'nameEn' | 'setName' | 'official'>;

/** Sets whose name on JustTCG and TCGplayer differs from TCGdex's. Only sets with cards that have no TCGplayer number. */
const EN: Record<string, string> = {
  xyp: 'XY Promos', bwp: 'Black and White Promos', dpp: 'Diamond and Pearl Promos', sma: 'Hidden Fates: Shiny Vault', mep: 'ME: Mega Evolution Promo', sm1: 'SM Base Set', xy1: 'XY Base Set', bw1: 'Black and White', dp1: 'Diamond and Pearl', ru1: 'Rumble',
  'tk-xy-n': 'XY Trainer Kit: Sylveon & Noivern', 'tk-xy-sy': 'XY Trainer Kit: Sylveon & Noivern', 'tk-hs-g': 'HGSS Trainer Kit: Gyarados & Raichu',
};
/** TCGplayer puts the era in front of these: "EX Delta Species", "XY - Flashfire", "SM - Team Up". */
const eraName = (id: string, name: string) => (/^ex\d+$/.test(id) ? `EX ${name}` : /^xy([2-9]|1[0-2])$/.test(id) ? `XY - ${name}` : /^sm([2-9]|1[0-2]|7\.5)$/.test(id) ? `SM - ${name}` : name);
const JA: Record<string, string> = {
  CP1: "CP1: Magma Gang vs Aqua Gang: Double Crisis",
  E1: "Base Expansion Pack",
  E2: "The Town on No Map",
  E3: "Wind from the Sea",
  E4: "Split Earth",
  E5: "Mysterious Mountains",
  "M-P": "M-P Promotional Cards",
  M2a: "M2a: High Class Pack: MEGA Dream ex",
  MC: "Start Deck 100 Battle Collection",
  PCG1: "Flight of Legends",
  PCG2: "Clash of the Blue Sky",
  PCG3: "Rocket Gang Strikes Back",
  PCG4: "Golden Sky, Silvery Ocean",
  PCG5: "Mirage Forest",
  PCG6: "Holon Research Tower",
  PCG7: "Holon Phantom",
  PCG8: "Miracle Crystal",
  PCG9: "Offense and Defense of the Furthest Ends",
  PMCG2: "Pokemon Jungle",
  PMCG5: "Leaders' Stadium",
  PMCG6: "Challenge from the Darkness",
  S4a: "S4a: Shiny Star V",
  S8a: "S8a: 25th Anniversary Collection",
  S8b: "S8b: VMAX Climax",
  SM10: "SM10: Double Blaze",
  SM10a: "SM10a: GG End",
  SM10b: "SM10b: Sky Legend",
  SM11: "SM11: Miracle Twin",
  SM11a: "SM11a: Remix Bout",
  SM11b: "SM11b: Dream League",
  SM12: "SM12: Alter Genesis",
  SM12a: "SM12a: TAG TEAM GX: Tag All Stars",
  SM1M: "SM1M: Collection Moon",
  SM1S: "SM1S: Collection Sun",
  SM1p: "sm1+: Enhanced Expansion Pack Sun & Moon",
  SM2K: "SM2K: Islands Await You",
  SM2L: "SM2L: Alolan Moonlight",
  SM2p: "SM2+: Facing a New Trial",
  SM3H: "SM3H: To Have Seen the Battle Rainbow",
  SM3N: "SM3N: Darkness that Consumes Light",
  SM4A: "SM4A: Ultradimensional Beasts",
  SM4S: "SM4S: Awakened Heroes",
  SM4p: "SM4+: GX Battle Boost",
  SM5M: "SM5M: Ultra Moon",
  SM5S: "SM5S: Ultra Sun",
  SM5p: "SM5+: Ultra Force",
  SM6: "SM6: Forbidden Light",
  SM6a: "SM6a: Dragon Storm",
  SM6b: "SM6b: Champion Road",
  SM7: "SM7: Sky-Splitting Charisma",
  SM7a: "SM7a: Thunderclap Spark",
  SM7b: "SM7b: Fairy Rise",
  SM8: "SM8: Super-Burst Impact",
  SM8a: "SM8a: Dark Order",
  SM8b: "SM8b: GX Ultra Shiny",
  SM9: "SM9: Tag Bolt",
  SM9a: "SM9a: Night Unison",
  SM9b: "SM9b: Full Metal Wall",
  "SV-P": "SV-P Promotional Cards",
  SV2a: "SV2a: Pokemon Card 151",
  SV8: "SV8: Super Electric Breaker",
  VS1: "Pokemon VS",
  WCS23: "WCS23: 2023 World Championships Yokohama Deck: Pikachu",
  neo1: "Gold, Silver, to a New World...",
  neo2: "Crossing the Ruins...",
  neo3: "Awakening Legends",
  neo4: "Darkness, and to Light...",
  web1: "Pokemon Web",
};

const plain = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019\u02bc]/g, "'").toLowerCase();
const words = (s: string) => plain(s).replace(/&/g, ' and ').replace(/'/g, '').replace(/[^a-z0-9+]+/g, ' ').trim();
/** "SV08: Surging Sparks", "XY - Flashfire" and "EX Delta Species" are Surging Sparks, Flashfire and Delta Species. */
const setWords = (s: string) => words(plain(s).replace(/^(sm|xy|bw|me\d*[a-z]?|swsh\d*|sv\d+(pt5)?)\s*(:| - )\s*/, '')).replace(/^ex /, '');
const slug = (s: string) => plain(s).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const DELTA = /\s*(\(delta species\)|\uff08\u30c7\u30eb\u30bf\u7a2e\uff09|\u03b4)/gi;
/** One spelling for both sides. A mark in brackets that isn't understood stays, so that a special version never passes for the ordinary card. */
const cardWords = (s: string) => words(s.replace(DELTA, '').replace(/\s*-\s*[a-z]*\d+[a-z]?(\/\S+)?(?=\s*(\(|$))/i, '').replace(/\s*\(\d+\)/, '')
  .replace(/\s*[\u2605\u2606]/g, ' star').replace(/\s*\u25c7/g, ' prism star').replace(/\(gold star\)/i, 'star').replace(/\u2640/g, ' f').replace(/\u2642/g, ' m').replace(/\(/g, ' (').replace(/\(([^)]*)\)/g, ' + $1'));
export const digits = (s: string) => plain(s).trim().replace(/^([a-z]*)0+(?=\d)/, '$1');

/** The name without any mark in brackets, for a product that is already known to be the only one with its set and number. */
export const bareName = (s: string) => cardWords(s.replace(/[\u2605\u2606]/g, ' star ').replace(/\((gold )?star\)/i, ' star ').replace(DELTA, '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/\blv\.? ?x\b/i, '').replace(/\s+/g, ' ').trim());

/** What to type into JustTCG's search, or null when the card has no English name to search for. */
export const searchName = (c: Card): string | null => { const n = (c.lang === 'ja' ? c.nameEn : c.name)?.replace(DELTA, '').replace(/\s*[\u2605\u2606\u25c7]/g, '').replace(/[\u2640\u2642]/g, '').replace(/\u2019/g, "'").trim(); return n || null; };
// The Radiant Collection cards of two sets are listed as a set of their own
const known = (c: Pick<Card, 'lang' | 'setId' | 'num' | 'setName'>) => (c.lang === 'ja' ? JA[c.setId] : EN[c.setId] ?? (/^RC\d/.test(c.num) ? `${c.setName}: Radiant Collection` : eraName(c.setId, c.setName)));
/** JustTCG's own ID for the set, where its name is known. */
export const setSlug = (c: Card): string | null => { const n = known(c); return n ? `${slug(n)}-${c.lang === 'ja' ? 'pokemon-japan' : 'pokemon'}` : null; };

export const sameSet = (c: Pick<Card, 'lang' | 'setId' | 'num' | 'setName'>, name: string) => {
  const n = known(c); if (n && (setWords(name) === setWords(n) || words(name) === words(n))) return true;
  // Newer Japanese sets start with their code, like "SM8b: GX Ultra Shiny"
  return c.lang === 'ja' && plain(name).split(':')[0].trim().replace('+', 'p') === c.setId.toLowerCase() && name.includes(':');
};
const sameNumber = (c: Card, no: string) => {
  // The catalog's count of a set is wrong for a few Japanese ones, so only English cards need the second number to fit
  const [a, b] = no.split('/'); if (digits(a) !== digits(c.num)) return false;
  return c.lang === 'ja' || !b || !/^\d+$/.test(b.trim()) || c.official === null || Number(b) === c.official;
};
const sameName = (c: Card, name: string) => {
  const n = cardWords(name); if (c.lang === 'en') return n === cardWords(c.name);
  // The catalog only knows the species of a Japanese card in English. Its number and set already say which card it is
  const s = c.nameEn && words(c.nameEn); return !!s && !n.includes('+ ') && ` ${n} `.includes(` ${s} `);
};
/** JustTCG's entry for exactly this card, or null when none fits or more than one does. */
export function oneMatch(c: Card, list: any[]): any | null {
  const fit = list.filter((x) => x?.tcgplayerId && typeof x.name === 'string' && typeof x.number === 'string' && typeof x.set_name === 'string' && sameSet(c, x.set_name) && sameNumber(c, x.number) && sameName(c, x.name));
  return new Set(fit.map((x) => String(x.tcgplayerId))).size === 1 ? fit[0] : null;
}
