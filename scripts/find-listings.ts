// Finds TCGplayer's product number for cards TCGdex has none for, and writes assets/listings.json.
//   npx tsx scripts/find-listings.ts products.json assets/catalog.db
// products.json is a list of { id, name, set, number, ja } taken from TCGplayer's catalog.
// products.json is only needed for this step. The app never downloads it. Afterwards raise LISTINGS in src/db/listings.ts.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { bareName, digits, sameSet } from '../src/core/justname';

const [inFile, dbFile] = process.argv.slice(2);
type P = { id: string; name: string; set: string; number: string; ja: boolean };
const products: P[] = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const at = new Map<string, P[]>(); for (const p of products) { const k = `${p.ja ? 'ja' : 'en'} ${digits(p.number.split('/')[0])}`; at.set(k, [...(at.get(k) ?? []), p]); }
const db = new DatabaseSync(dbFile, { readOnly: true });
const cards = db.prepare('SELECT c.lang, c.id, c.setId, c.num, c.name, c.nameEn, c.vs, c.tp, s.name setName, s.official FROM cards c JOIN sets s ON s.id=c.setId AND s.lang=c.lang').all() as any[];

// These mark a second version of a card that also exists without the mark
const VERSION = /staff|cosmos|cracked ice|pattern|mirror|prerelease|league|worlds|place|top |stamp|non-holo|holofoil|jumbo|exclusive|error/i;
/** The one product with this card's set and number, if its name agrees. More than one, or a special version, is left out. */
function listing(c: any): string | null {
  const alt = c.lang === 'en' && /^\d+[ab]$/.test(c.num);
  const same = (at.get(`${c.lang} ${digits(c.num)}`) ?? []).filter((p) => (alt ? p.set === 'Alternate Art Promos' && Number(p.number.split('/')[1]) === c.official : sameSet(c, p.set)));
  const plain = same.filter((p) => !/[([]/.test(p.name.replace(/\((delta species|\d+|[a-z]{0,2}\d+)\)/gi, '')));
  const fit = plain.length ? plain : same.filter((p) => !VERSION.test(p.name));
  if (fit.length !== 1) return null; const p = fit[0]; const n = bareName(p.name);
  if (c.lang === 'en') return n === bareName(c.name) ? p.id : null;
  const s = c.nameEn && bareName(c.nameEn); return s && ` ${n} `.includes(` ${s} `) ? p.id : null;
}

const out: Record<string, Record<string, number>> = { en: {}, ja: {} }; const n: any = {}; const off: string[] = [];
for (const c of cards) {
  const t = (n[c.lang] ??= { known: 0, agree: 0, differ: 0, missing: 0, found: 0 }); const ids = [c.tp, ...JSON.parse(c.vs).map((v: any) => v.tp)].filter(Boolean).map(String); const p = listing(c);
  if (ids.length) { t.known++; if (p) { if (ids.includes(p)) t.agree++; else { t.differ++; off.push([c.setId, c.num, c.name, p, ids.join()].join(' | ')); } } }
  else { t.missing++; if (p) { t.found++; out[c.lang][c.id] = Number(p); } }
}
fs.writeFileSync('assets/listings.json', JSON.stringify(out, null, 0).replace(/,"/g, ',\n"') + '\n');
console.log(n); if (off.length) console.log('Different from TCGdex:\n' + off.slice(0, 60).join('\n'));
