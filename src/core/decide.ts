import type { PictureHit } from '../../modules/card-ocr';
import type { CatalogCard } from './types';
import { numKey } from './text';
import type { ScanClues } from './match';

/** Set from vision/evaluate.py. Distances run from 0 (same picture) to about 0.5 (unrelated). */
export const SURE = 0.25;  // further away than this, the picture says nothing
export const CLOSE = 0.05; // cards this near the best one look alike
const PATIENCE = 1400;     // how long to wait for text before asking, in ms
const GONE = 500;          // a card has left when it has not been seen for this long (see `gone`),
const GONE_FRAMES = 4;     // and for this many frames, so a slow phone does not add it twice

export type Decision = { do: 'wait'; id: string | null } | { do: 'add'; id: string } | { do: 'ask'; ids: string[] };

/**
 * Turns a stream of picture matches and text reads into single cards.
 * A card is only added when frames agree, and never twice until it has left the view.
 */
export class Decider {
  private votes: { id: string; at: number }[] = [];
  private held: { ids: Set<string>; seen: number; missed: number } | null = null; // the card already dealt with
  private tie: { ids: string[]; since: number } | null = null;

  /** Bulk scanning waits longer, because there a card that comes back counts as another copy. A bit of glare must not look like that. */
  gone = GONE;

  reset() { this.votes = []; this.held = null; this.tie = null; }
  /** Marks a card as dealt with, so it is not offered again while it stays in view. */
  hold(ids: string[], now: number) { this.held = { ids: new Set(ids), seen: now, missed: 0 }; this.votes = []; this.tie = null; }

  picture(hits: PictureHit[], now: number): Decision {
    const top = hits[0];
    if (this.held && top && this.held.ids.has(top.id) && top.d <= SURE) { this.held.seen = now; this.held.missed = 0; return { do: 'wait', id: null }; }
    if (this.held && ++this.held.missed >= GONE_FRAMES && now - this.held.seen > this.gone) this.held = null;
    if (!top || top.d > SURE) { if (this.tie && now - this.tie.since > PATIENCE * 2) this.tie = null; return { do: 'wait', id: null }; }
    const alike = hits.filter((h) => h.d <= top.d + CLOSE && h.d <= SURE + CLOSE).map((h) => h.id);
    if (alike.length === 1) { this.tie = null; return this.vote(top.id, top.d < 0.17 ? 2 : 3, now); }
    this.votes = [];
    // Same picture on several cards: wait for the number, then ask
    if (!this.tie || !this.tie.ids.some((i) => alike.includes(i)) || now - this.tie.since > PATIENCE * 3) this.tie = { ids: alike, since: now };
    else this.tie.ids = [...new Set([...this.tie.ids, ...alike])].slice(0, 12);
    if (now - this.tie.since > PATIENCE) return { do: 'ask', ids: this.tie.ids };
    return { do: 'wait', id: top.id };
  }

  waitingOn(): string[] { return this.tie?.ids ?? []; }

  /** Uses the collector number to pick between look-alikes. */
  text(clues: ScanClues, cards: CatalogCard[], now: number): Decision {
    if (!this.tie) return { do: 'wait', id: null };
    const pool = cards.filter((c) => this.tie!.ids.includes(c.id));
    const fits = (c: CatalogCard, strict: boolean) => clues.numbers.some((n) => numKey(n.num) === numKey(c.num) && (!strict || (n.denom !== null && (numKey(n.denom) === String(c.official) || numKey(n.denom) === (c.setAbbr ?? '').toUpperCase()))));
    let left = pool.filter((c) => fits(c, true));
    if (!left.length) left = pool.filter((c) => fits(c, false));
    if (left.length !== 1) return { do: 'wait', id: null };
    // Two different kinds of evidence already agree here: the picture and the printed number
    const id = left[0].id; this.hold(this.tie.ids, now); return { do: 'add', id };
  }

  private vote(id: string, need: number, now: number): Decision {
    this.votes = [...this.votes.filter((v) => now - v.at < 5000), { id, at: now }].slice(-5);
    if (this.votes.filter((v) => v.id === id).length < need || this.votes[this.votes.length - 1].id !== id) return { do: 'wait', id };
    this.hold([id], now); return { do: 'add', id };
  }
}
