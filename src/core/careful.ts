import type { PictureHit } from '../../modules/card-ocr';
import { CLOSE, SURE, type Decision } from './decide';
import { nameScore, type MatchResult, type ScanClues } from './match';
import pictured from './pictured.json';
import { fold, numKey } from './text';
import type { CatalogCard } from './types';

/**
 * Scanning Japanese cards. Two in five have no stored picture, and then the nearest picture is some other card
 * with the same colors. So a picture counts alone only when it is almost exact and no unpictured card could be meant.
 * Otherwise the printed name and number decide, out of every card.
 */
export const EXACT = 0.08; // nearer than different cards get: the closest wrong card is usually at 0.12 to 0.18
const PATIENCE = 2600;     // how long to wait for readable text before asking, in ms
const SLOW = 7000;         // the same when no text helps but the picture is almost exact
const GONE_FRAMES = 4;
const STILL = 2500;        // a card shape with no match counts as the same card for this long after it was last read

const SETS = new Set(pictured.sets), EXCEPT = new Set(pictured.except);
export const hasPicture = (c: { id: string; setId: string }) => SETS.has(c.setId) && !EXCEPT.has(c.id);
/** Cards from different eras have different frames, so their pictures are never mixed up. */
const ERAS = ['2001-12', '2003-01', '2006-11', '2010-12', '2013-10', '2016-12', '2019-11', '2022-12'];
const era = (release: string | null) => ERAS.filter((e) => (release ?? '') >= e).length;

export class Unpictured {
  private names = new Map<string, Set<number>>();
  constructor(all: { id: string; setId: string; name: string; release: string | null }[]) {
    for (const c of all) if (!hasPicture(c)) { const k = fold(c.name); this.names.set(k, (this.names.get(k) ?? new Set()).add(era(c.release))); }
  }
  /** Whether another card with this name and a similar frame has no picture, so this one's picture proves nothing. */
  twin(c: CatalogCard) { return !!this.names.get(fold(c.name))?.has(era(c.release)); }
}

/** What the printed text says. `both`: it fits what the picture shows. `text`: only the text says so. `clash`: the picture should have shown this card, and didn't. */
export type Reading = { id: string; how: 'both' | 'text' | 'clash' } | null;
export function judge(res: MatchResult, clues: ScanClues, pictures: CatalogCard[], pool: CatalogCard[], twin: (c: CatalogCard) => boolean): Reading {
  const shown = new Set(pictures.map((c) => c.id)), best = res.confident ? res.matches[0].card : null;
  if (best) return { id: best.id, how: shown.has(best.id) ? 'both' : !hasPicture(best) || !pictures.length ? 'text' : 'clash' };
  const score = (c: CatalogCard) => nameScore(c, clues.names);
  const named = pool.reduce((m, c) => Math.max(m, score(c)), 0);
  // The number and set size, when no card without a picture shares them and the name doesn't say otherwise
  const exact = pool.filter((c) => clues.numbers.some((n) => n.denom !== null && numKey(n.num) === numKey(c.num) && numKey(n.denom) === String(c.official)));
  const fit = exact.filter((c) => shown.has(c.id));
  if (fit.length === 1 && exact.every((c) => c === fit[0] || hasPicture(c)) && (named < 0.9 || score(fit[0]) >= named)) return { id: fit[0].id, how: 'both' };
  // The name, when the picture leaves one card with it and the number wasn't readable
  const top = pictures[0];
  if (top && !clues.numbers.length && score(top) >= 0.9 && score(top) >= named && !twin(top) && pictures.filter((c) => fold(c.name) === fold(top.name)).length === 1) return { id: top.id, how: 'both' };
  return null;
}
/** What to offer when asking: cards that fit the text first, then the nearest pictures. */
export function offers(res: MatchResult | null, clues: ScanClues | null, pictures: string[], most = 8): string[] {
  const read = res && clues ? res.matches.filter((m) => m.score >= 0.6 || nameScore(m.card, clues.names) >= 0.72).map((m) => m.card.id) : [];
  return [...new Set([...read.slice(0, pictures.length ? most - 2 : most), ...pictures])].slice(0, most);
}

/** Turns pictures and text into single cards, like `Decider`, but never adds on a picture that only looks similar. */
export class Careful {
  gone = 500;
  private votes: { id: string; at: number }[] = [];
  private open: { ids: string[]; since: number; heard: number } | null = null;                               // a card that is being read
  private held: { card: string | null; ids: Set<string>; loose: boolean; read: number } | null = null; // the card already dealt with
  private reads: string[] = []; // the last few, since the view was last empty
  private around: string[] = [];
  private seen = 0; private missed = 0;

  reset() { this.votes = []; this.open = null; this.held = null; this.reads = []; this.around = []; this.missed = 0; }
  /** Marks a card as dealt with while it stays in view. `loose` means its picture isn't stored, so what it looks like may change from frame to frame. */
  hold(ids: string[], now: number, card: string | null = null, loose = true) { this.held = { card, ids: new Set(ids), loose, read: now }; this.open = null; this.votes = []; this.reads = []; this.seen = now; this.missed = 0; }
  /** The pictures the text should be compared with. */
  waitingOn(): string[] { return this.open?.ids ?? this.around; }
  /** How long a card has been read without an answer, in ms. */
  trying(now: number) { return this.open ? now - this.open.since : 0; }

  /** `alone` says whether this card's picture is proof enough. `shape` is whether anything card-shaped is in view. */
  picture(hits: PictureHit[], now: number, shape: boolean, alone: (id: string) => boolean): Decision {
    const top = hits[0] && hits[0].d <= SURE ? hits[0] : null;
    const same = top && (!this.held || this.held.loose || this.held.ids.has(top.id));
    if (same || (this.held?.loose && shape && now - this.held.read < STILL)) { this.seen = now; this.missed = 0; }
    else if (++this.missed >= GONE_FRAMES && now - this.seen > this.gone) { this.held = null; this.open = null; this.votes = []; this.reads = []; this.around = []; }
    if (!top) return { do: 'wait', id: null };
    const alike = hits.filter((h) => h.d <= top.d + CLOSE && h.d <= SURE + CLOSE).map((h) => h.id); this.around = alike;
    if (this.held?.ids.has(top.id)) { if (!this.held.loose) this.votes = []; return { do: 'wait', id: null }; }
    const proof = alike.length === 1 && top.d <= EXACT && alone(top.id);
    if (proof) {
      this.votes = [...this.votes.filter((v) => now - v.at < 5000 && v.id === top.id), { id: top.id, at: now }];
      if (this.votes.length < (this.held ? 4 : 2)) return { do: 'wait', id: null };
      this.hold([top.id], now, top.id, false); return { do: 'add', id: top.id };
    }
    this.votes = [];
    if (this.held) return { do: 'wait', id: null };
    this.open = { since: this.open?.since ?? now, heard: this.open?.heard ?? 0, ids: [...new Set([...alike, ...(this.open?.ids ?? [])])].slice(0, 12) };
    const t = now - this.open.since; // a list of cards that only look similar helps nobody, so without useful text it keeps reading
    return (this.open.heard > 1 && t > PATIENCE) || (top.d <= EXACT && t > SLOW) ? { do: 'ask', ids: this.open.ids } : { do: 'wait', id: top.id };
  }

  /** `useful` says whether the text points to any card at all. */
  text(r: Reading, now: number, useful = !!r): Decision {
    const wait: Decision = { do: 'wait', id: null }; if (this.open && useful) this.open.heard++;
    if (!r) return wait;
    if (this.held?.card === r.id) { this.held.read = now; this.reads = []; return wait; }
    this.reads = [...this.reads, r.id].slice(-4);
    const twice = this.reads.filter((x) => x === r.id).length >= 2;
    if (this.held && (!this.held.loose || r.how === 'clash' || !twice)) return wait;
    if (r.how !== 'both' && !twice) return wait;
    if (r.how === 'clash') return { do: 'ask', ids: [r.id, ...this.waitingOn()] };
    this.hold([r.id, ...this.waitingOn()], now, r.id); return { do: 'add', id: r.id };
  }
}
