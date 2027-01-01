import type { CatalogCard, Lang } from './types';
import { fold, numKey, similarity } from './text';

export type OcrLine = { text: string; x: number; y: number; w: number; h: number };
export type ScanClues = { numbers: { num: string; denom: string | null }[]; names: string[]; tokens: Set<string> };

const NOISE = /^(basic|stage ?[12]|evolves|hp|weakness|resistance|retreat|illus|trainer|supporter|item|ability|pokemon|energy|たね|[12]進化|特性|弱点|抵抗力|にげる|グッズ|サポート)/i;
/** Small print that gets read together with the name next to it, as in "たねゴース". */
const STAGE_JA = /^(たね|[12l]\s*進化)\s*(?=[\p{L}]{2})/u;
const digitFix = (s: string) => s.replace(/[OoQ]/g, '0').replace(/[Il|]/g, '1');

/** Pulls collector numbers and likely names out of recognized text. */
export function readClues(lines: OcrLine[]): ScanClues {
  const numbers = new Map<string, { num: string; denom: string | null }>();
  const names: { text: string; score: number }[] = [];
  const tokens = new Set<string>();
  const top = Math.min(...lines.map((l) => l.y), Infinity);
  const bottom = Math.max(...lines.map((l) => l.y + l.h), 0);
  const span = Math.max(bottom - top, 1);
  for (const l of lines) {
    const t = l.text.normalize('NFKC').trim();
    for (const w of t.split(/[^\p{L}\p{N}-]+/u)) if (w.length >= 2 && w.length <= 8) tokens.add(w.toUpperCase());
    for (const m of t.matchAll(/([A-Z]{0,4}[\dOIl|]{1,4}[a-z]?)\s*\/\s*([A-Z-]{0,4}[\dOIl|]{1,4}|[A-Z]{1,3}-P)/g)) {
      const clean = (s: string) => { const p = s.match(/^([A-Z]*?)([\dOIl|]+)([a-z]?)$/); return p ? p[1] + digitFix(p[2]) + p[3] : s; };
      const num = clean(m[1]); const denom = clean(m[2]);
      if (/\d/.test(num)) numbers.set(`${num}/${denom}`, { num, denom });
      // "M3 047/080" read without its space: the set code is not part of the number
      const stuck = /^(?:[A-Z]+\d{0,2}|\d)(\d{3})$/.exec(num); if (stuck && /^\d{3}$/.test(denom)) numbers.set(`${stuck[1]}/${denom}`, { num: stuck[1], denom });
    }
    for (const m of t.matchAll(/\b(SWSH|SM|XY|BW|DP|HGSS|SVP?|MEP)\s?(?:EN\s?)?(\d{2,3})\b/g)) {
      numbers.set(m[1] + m[2], { num: m[1] + m[2], denom: null });
      numbers.set('p' + m[2], { num: m[2], denom: m[1] });
    }
    const name = t.replace(STAGE_JA, '').replace(/\bHP\s*\d+.*$/i, '').replace(/\d{2,3}\s*HP.*$/i, '').replace(/[^\p{L}\p{N}&'’.\- ]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (name.length >= 2 && name.length <= 34 && /\p{L}{2}/u.test(name) && !NOISE.test(name)) {
      const rel = (l.y - top) / span;
      if (rel < 0.45) names.push({ text: name, score: l.h * (1 - rel) });
    }
  }
  return { numbers: [...numbers.values()], names: names.sort((a, b) => b.score - a.score).slice(0, 5).map((n) => n.text), tokens };
}

export function nameScore(card: CatalogCard, names: string[]): number {
  let best = 0;
  const target = fold(card.name);
  for (const n of names) {
    const f = fold(n);
    let s = similarity(f, target);
    if (target.length >= 3 && f.includes(target)) s = Math.max(s, 0.95 - Math.min(0.25, (f.length - target.length) * 0.01));
    best = Math.max(best, s);
  }
  return best;
}

export type Match = { card: CatalogCard; score: number };
export type MatchResult = { matches: Match[]; confident: boolean; exactName: boolean };

/**
 * Ranks catalog cards against the clues. `confident` means one card clearly wins on number,
 * set size AND name, so it is safe to queue without asking.
 */
export function rank(cards: CatalogCard[], clues: ScanClues, _lang: Lang): MatchResult {
  const matches = cards.map((card) => {
    const ns = nameScore(card, clues.names);
    let num = 0;
    for (const c of clues.numbers) {
      if (numKey(c.num) !== numKey(card.num)) continue;
      const d = c.denom ? numKey(c.denom) : null;
      const exact = d !== null && (d === String(card.official) || d === (card.setAbbr ?? '').toUpperCase() || d === card.setId.toUpperCase() || card.setId.toUpperCase().startsWith(d + 'P') || (/^[A-Z]+\d+$/.test(d) && d.replace(/\d+$/, '') === numKey(card.num).replace(/\d+$/, '')));
      num = Math.max(num, exact ? 1 : d === null ? 0.8 : 0.3);
    }
    const abbr = [card.setAbbr, card.setId].some((a) => a && a.length >= 2 && clues.tokens.has(a.toUpperCase())) ? 0.15 : 0;
    return { card, score: num * 0.5 + ns * 0.5 + abbr, num, ns };
  }).filter((m) => m.score >= 0.4).sort((a, b) => b.score - a.score);
  const [a, b] = matches;
  const confident = !!a && a.num >= 0.8 && a.ns >= 0.72 && (!b || a.score - b.score >= 0.08)
    // A neighbour in the same set whose name fits better means the number was probably misread
    && !matches.some((m) => m.card.setId === a.card.setId && m.ns > a.ns + 0.03);
  return { matches: matches.slice(0, 12).map(({ card, score }) => ({ card, score })), confident, exactName: !!a && a.ns >= 0.94 };
}
