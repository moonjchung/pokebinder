// Turns catalog.json (from read-catalog.mjs) into the SQLite file that ships in the app.
//   node scripts/build-catalog-db.mjs catalog.json assets/catalog.db
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

const [inFile, outFile] = process.argv.slice(2);
const { sets, cards } = JSON.parse(fs.readFileSync(inFile, 'utf8'));
fs.rmSync(outFile, { force: true });
const db = new DatabaseSync(outFile);

// Keep both helpers in step with src/core/text.ts
const fold = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`.:]/g, '').replace(/[-–—_]/g, ' ').replace(/\s+/g, ' ').trim();
const numKey = (s) => s.toUpperCase().replace(/\s+/g, '').replace(/(^|[^0-9])0+(?=\d)/g, '$1');

// English species names, so Japanese cards can be found by typing "Charizard"
const species = new Map();
for (const c of cards) {
  if (c.lang !== 'en' || c.dex?.length !== 1) continue;
  const cur = species.get(c.dex[0]);
  if (!cur || c.name.length < cur.length) species.set(c.dex[0], c.name);
}

db.exec(`
  PRAGMA page_size = 4096;
  CREATE TABLE sets (lang TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, serieId TEXT, serie TEXT, official INTEGER, release TEXT, abbr TEXT, n INTEGER NOT NULL, PRIMARY KEY (lang, id)) WITHOUT ROWID;
  CREATE TABLE cards (lang TEXT NOT NULL, id TEXT NOT NULL, setId TEXT NOT NULL, num TEXT NOT NULL, numKey TEXT NOT NULL, ord INTEGER NOT NULL, name TEXT NOT NULL, nameEn TEXT, search TEXT NOT NULL, rarity TEXT, cat TEXT, ill TEXT, vs TEXT NOT NULL, tp INTEGER, cm INTEGER, PRIMARY KEY (lang, id)) WITHOUT ROWID;
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
`);
const iS = db.prepare('INSERT INTO sets VALUES (?,?,?,?,?,?,?,?,?)');
const iC = db.prepare('INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
db.exec('BEGIN');
for (const s of sets) iS.run(s.lang, s.id, s.name, s.serieId, s.serie, s.official, s.release, s.abbr, s.n);
let dup = 0;
for (const c of cards) {
  const nameEn = c.lang === 'ja' && c.dex?.length ? c.dex.map((d) => species.get(d)).filter(Boolean).join(' & ') || null : null;
  const digits = c.num.match(/\d+/);
  const ord = (/^\d/.test(c.num) ? 0 : 1_000_000) + (digits ? Number(digits[0]) : 0);
  try {
    iC.run(c.lang, `${c.set}-${c.num}`, c.set, c.num, numKey(c.num), ord, c.name, nameEn, fold(nameEn ? `${c.name} ${nameEn}` : c.name), c.rarity, c.cat, c.ill, JSON.stringify(c.vs), c.tp, c.cm);
  } catch (e) { dup++; if (dup < 4) console.log(e.message, c.set, c.num); }
}
db.prepare('INSERT INTO meta VALUES (?,?)').run('built', new Date().toISOString().slice(0, 10));
db.exec('COMMIT; CREATE INDEX cards_num ON cards (lang, numKey); CREATE INDEX cards_set ON cards (lang, setId, ord); VACUUM;');
console.log({ sets: sets.length, cards: db.prepare('SELECT count(*) n FROM cards').get().n, dup, mb: (fs.statSync(outFile).size / 1e6).toFixed(1) });
