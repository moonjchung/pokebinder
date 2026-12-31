import { CONDITION_NAMES, type CatalogCard, type Condition, type Lang } from '../core/types';
import { asSold, oddity } from '../core/variants';

const BASE = 'https://api.tcgdex.net/v2';
export class HttpError extends Error { constructor(readonly status: number, readonly retryAfter: number | null) { super(`TCGdex answered ${status}`); } }

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Spaces requests out and caps how many run at once, to stay polite to a free service. */
export class Client {
  private active = 0; private nextAt = 0; private queue: (() => void)[] = [];
  constructor(private fetcher: typeof fetch = (...a) => fetch(...a), private gap = 110, private max = 4, private timeout = 12_000, private backoff = 500) {}

  private async slot<T>(run: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((r) => this.queue.push(r));
    else this.active++;
    try {
      const now = Date.now(); const at = Math.max(now, this.nextAt); this.nextAt = at + this.gap;
      if (at > now) await wait(at - now);
      return await run();
    } finally { const next = this.queue.shift(); if (next) next(); else this.active--; }
  }

  async json(path: string, tries = 3): Promise<any> {
    for (let i = 1; ; i++) {
      try {
        return await this.slot(async () => {
          const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), this.timeout);
          try {
            const res = await this.fetcher(BASE + path, { headers: { Accept: 'application/json' }, signal: ctl.signal });
            if (!res.ok) { const ra = Number(res.headers.get('Retry-After')); throw new HttpError(res.status, ra > 0 ? Math.min(ra * 1000, 60_000) : null); }
            return await res.json();
          } finally { clearTimeout(t); }
        });
      } catch (e) {
        const retry = !(e instanceof HttpError) || e.status === 429 || e.status >= 500;
        if (!retry || i >= tries) throw e;
        await wait(e instanceof HttpError && e.retryAfter ? e.retryAfter : this.backoff * 2 ** (i - 1));
      }
    }
  }
  /** null means TCGdex does not have the card. Network trouble throws. */
  async card(lang: Lang, id: string): Promise<any | null> {
    try { return await this.json(`/${lang}/cards/${encodeURIComponent(id)}`); } catch (e) { if (e instanceof HttpError && e.status === 404) return null; throw e; }
  }
  sets(lang: Lang): Promise<any[]> { return this.json(`/${lang}/sets`); }
  set(lang: Lang, id: string): Promise<any> { return this.json(`/${lang}/sets/${encodeURIComponent(id)}`); }
}

export const imageUrl = (c: { lang: Lang; serieId: string | null; setId: string; num: string }, q: 'low' | 'high' = 'low') =>
  c.serieId ? `https://assets.tcgdex.net/${c.lang}/${c.serieId}/${c.setId}/${encodeURIComponent(c.num)}/${q}.webp` : null;

export function ebaySoldUrl(c: { name: string; nameEn?: string | null; setName: string; num: string; official: number | null; lang: Lang; variantLabel?: string; grader?: string; grade?: string; conditionName?: string }) {
  const v = c.variantLabel && !/^(Normal|Holo|Printing not set)$/.test(c.variantLabel) ? c.variantLabel : '';
  const words = [c.lang === 'ja' ? c.nameEn ?? c.name : c.name, c.official ? `${c.num}/${c.official}` : c.num, c.lang === 'ja' ? 'Japanese' : c.setName, v, c.grader ? `${c.grader} ${c.grade}` : c.conditionName && c.conditionName !== 'Near Mint' ? c.conditionName : ''];
  return `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(words.filter(Boolean).join(' '))}&LH_Sold=1&LH_Complete=1`;
}

const TCG_PRINTING: Record<string, string> = { normal: 'Normal', holo: 'Holofoil', reverse: 'Reverse Holofoil' };
/** TCGplayer's number for the product that holds one printing, or null when it isn't known. */
export function productFor(card: Pick<CatalogCard, 'variants' | 'tp'> & { setId?: string }, variantKey: string): number | null {
  const own = card.variants.find((v) => v.key === variantKey);
  // An ordinary printing can share the page of another ordinary one. A special foil or stamp has a page of its own.
  const plain = own ? oddity(asSold(card.setId, own)) === 0 : /^(normal|holo|reverse)(\|{3}1st-edition)?$/.test(variantKey);
  return own?.tp ?? (plain ? card.variants.find((v) => v.tp && oddity(v) === 0)?.tp ?? card.tp : null);
}

/** The card's own TCGplayer page, set to its printing and condition. Falls back to a search when the product isn't known. */
export function tcgplayerUrl(card: Pick<CatalogCard, 'name' | 'nameEn' | 'num' | 'official' | 'lang' | 'variants' | 'tp'>, variantKey: string, condition?: Condition | null) {
  const tp = productFor(card, variantKey);
  const q = (o: Record<string, string | undefined | null>) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&');
  const filters = { Language: card.lang === 'ja' ? 'Japanese' : 'English', Printing: TCG_PRINTING[variantKey], Condition: condition && CONDITION_NAMES[condition] };
  if (tp) return `https://www.tcgplayer.com/product/${tp}?${q(filters)}`;
  const line = card.lang === 'ja' ? 'pokemon-japan' : 'pokemon';
  return `https://www.tcgplayer.com/search/${line}/product?${q({ productLineName: line, q: `${card.lang === 'ja' ? card.nameEn ?? card.name : card.name} ${card.official ? `${card.num}/${card.official}` : card.num}` })}`;
}
