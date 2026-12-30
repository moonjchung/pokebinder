import list from './symbols.json';

/** For each set with a symbol on TCGdex: the file type, the picture's size, and the part of it that isn't empty margin. Rebuilt with .github/symbols.py. */
const known = list as unknown as Record<string, [ext: string, w: number, h: number, left: number, top: number, right: number, bottom: number]>;
const TALL = 24, ROUND = 17, WIDE = 15, LONGEST = 30;

/** Where a set's symbol is and how to draw it: `box` is the light shape, `view` the visible symbol, `pic` the whole picture moved so that only the symbol shows. */
export function setSymbol(serieId: string | null, setId: string) {
  const k = known[`${serieId}/${setId}`]; if (!k) return null;
  const [ext, W, H, l, t, r, b] = k; const w = r - l, h = b - t; const wide = w / h > 1.25;
  const s = wide ? Math.min(WIDE / h, LONGEST / w) : ROUND / Math.max(w, h);
  return { uri: `https://assets.tcgdex.net/univ/${serieId}/${setId}/symbol.${ext}`, box: { width: wide ? w * s + 9 : TALL, height: TALL }, view: { width: w * s, height: h * s }, pic: { width: W * s, height: H * s, left: -l * s, top: -t * s } };
}
/** The artist as the catalog has it. A few names are stored twice in a row. */
export const artist = (ill: string | null | undefined): string | null => { const s = ill?.trim(); if (!s) return null; const half = s.slice(0, s.length / 2); return s.length % 2 === 0 && half.length > 3 && half + half === s ? half : s; };
