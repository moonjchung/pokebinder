/** Lowercase, accent-free text for matching names. Keep in step with scripts/build-catalog-db.mjs. */
export const fold = (s: string) =>
  s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`.:]/g, '').replace(/[-–—_]/g, ' ').replace(/\s+/g, ' ').trim();

/** "006" -> "6", "TG05" -> "TG5", so padded and unpadded numbers match. */
export const numKey = (s: string) => s.toUpperCase().replace(/\s+/g, '').replace(/(^|[^0-9])0+(?=\d)/g, '$1');

export type ParsedQuery = { name: string; num: string | null; denom: string | null };

/** Splits "Charizard 223/197", "TG05/TG30", "SWSH123" or "pikachu 25" into name and number. */
export function parseQuery(raw: string): ParsedQuery {
  const text = raw.normalize('NFKC').trim();
  const frac = text.match(/([A-Za-z]{0,5}\d{1,4}[A-Za-z]?)\s*\/\s*([A-Za-z-]{0,5}\d{0,4})/);
  if (frac) return { name: text.replace(frac[0], ' ').replace(/\s+/g, ' ').trim(), num: frac[1], denom: frac[2] || null };
  const alone = text.match(/^#?([A-Za-z]{0,5}\d{1,4}[a-z]?)$/);
  if (alone) return { name: '', num: alone[1], denom: null };
  const tail = text.match(/^(.*\S)\s+#?([A-Za-z]{0,5}\d{1,4}[a-z]?)$/);
  if (tail) return { name: tail[1], num: tail[2], denom: null };
  return { name: text, num: null, denom: null };
}

/** 0..1 similarity from edit distance. */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}
