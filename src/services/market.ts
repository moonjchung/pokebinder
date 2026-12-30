import { cheapest, type Cheapest } from '../core/prices';
import type { Lang } from '../core/types';
import type { LiveResult } from './pricing';

type Load = (lang: Lang, id: string) => Promise<LiveResult>;
/**
 * Market prices for the cards on screen, and only those. Scrolling on drops what is still waiting, so flicking through a set
 * doesn't ask for all of it. Each tag listens for its own card, so one price arriving doesn't draw the whole page again.
 */
export class Market {
  private got = new Map<string, Cheapest | null>(); private going = new Set<string>(); private waiting: string[] = []; private heard = new Set<() => void>(); private failed = 0; lost = false; on = false;
  constructor(private lang: Lang, private load: Load, private prefer: 'tcgplayer' | 'cardmarket') {}
  listen = (f: () => void) => { this.heard.add(f); return () => { this.heard.delete(f); }; };
  private tell() { this.heard.forEach((f) => f()); }
  /** undefined: not here yet. null: there is no price. */
  price(id: string) { return this.got.get(id); }
  turn(on: boolean) { this.on = on; if (!on) this.waiting = []; this.tell(); }
  want(ids: string[]) { if (!this.on) return; this.failed = 0; this.waiting = ids.filter((i) => !this.got.has(i) && !this.going.has(i)); while (this.going.size < 4 && this.waiting.length) void this.next(); }
  private async next() {
    const id = this.waiting.shift(); if (!id) return; this.going.add(id);
    const r = await this.load(this.lang, id).catch((): LiveResult => ({ live: null, fetchedAt: null, state: 'offline' })); this.going.delete(id);
    // Without a connection a card stays unpriced, to be asked for again on the next scroll, and a few in a row end the wait
    if (r.state === 'offline') { if (++this.failed >= 4) this.waiting = []; this.lost = true; } else { this.failed = 0; this.lost = r.state === 'saved'; this.got.set(id, r.live ? cheapest(r.live, this.prefer) : null); }
    this.tell(); if (this.on) await this.next();
  }
}
