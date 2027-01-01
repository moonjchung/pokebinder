import { foilOf } from '../src/core/variants';
import test from 'node:test'; import assert from 'node:assert/strict';
import { open, temp, fresh, catalog, usd, eur, fakeFetch } from './helpers';
import { migrate } from '../src/db/schema';
import * as B from '../src/db/binder'; import * as C from '../src/db/catalog'; import { flagGuessedPrintings } from '../src/db/repair';
import { bestQuote, parseLiveCard, quotesFor , cheapest } from '../src/core/prices';
import * as G from '../src/core/graph';
import { landing, reorder, scrollFor } from '../src/core/pager';
import { Decider } from '../src/core/decide';
import { artist, setSymbol } from '../src/core/symbols';
import symbols from '../src/core/symbols.json';
import { addScan, addVersion, takeBack } from '../src/core/tray';
import { readClues, type OcrLine } from '../src/core/match';
import { Careful, hasPicture, judge, offers, Unpictured } from '../src/core/careful'; import { readFileSync } from 'node:fs';
import { parseQuery, numKey } from '../src/core/text';
import { isGeneralPrice, summarize, money, parseAmount } from '../src/core/money';
import { parseCsv, readImport, toCsv } from '../src/core/csv';
import { Client, tcgplayerUrl } from '../src/services/tcgdex';
import { freshSince, getLive, refreshAll, returnToMarket, checkNewSets } from '../src/services/pricing';
import { echo, spread, tuck } from '../src/core/dock';
import { reached } from '../src/core/wish';
import { Market } from '../src/services/market';
import * as K from '../src/core/looked';
import * as J from '../src/services/justtcg';
import { toVariants as asVariants } from '../src/core/variants';
import { productFor as listingOf } from '../src/services/tcgdex';
import listings from '../assets/listings.json';
import { addListings } from '../src/db/listings'; import { needsRestore, restoreNumbers } from '../src/db/restore';
import * as D from '../src/services/daily'; import { getTag } from '../src/services/pricing';
import { oneMatch, searchName, setSlug } from '../src/core/justname';
import { buildBackup, buildCsv, matchPrinting, planImport, readBackup, restoreBackup, runImport } from '../src/services/transfer';

const client = (cards: any, log?: string[]) => new Client(fakeFetch(cards, log), 0, 4, 1000, 1);
const lines = (...t: [string, number, number?][]): OcrLine[] => t.map(([text, y, h]) => ({ text, x: 0, y, w: 100, h: h ?? 20 }));
const cat = catalog();
const card = async (id: string, lang: 'en' | 'ja' = 'en') => (await C.getCard(cat, lang, id))!;
const furret = { id: 'swsh3-136', name: 'Furret', pricing: { tcgplayer: usd({ normal: 0.1, 'reverse-holofoil': 0.4 }), cardmarket: eur({ trend: 0.05, 'trend-holo': 0.3 }) },
  variants_detailed: [{ type: 'normal', size: 'standard', variantId: 'a', thirdParty: { tcgplayer: 219333, cardmarket: 483559 }, pricing: { tcgplayer: usd({ normal: 0.1, 'reverse-holofoil': 0.4 }), cardmarket: eur({ trend: 0.05, 'trend-holo': 0.3 }) } },
    { type: 'reverse', size: 'standard', variantId: 'b', thirdParty: { tcgplayer: 219333, cardmarket: 483559 }, pricing: { tcgplayer: usd({ normal: 0.1, 'reverse-holofoil': 0.4 }), cardmarket: eur({ trend: 0.05, 'trend-holo': 0.3 }) } }] };
const copy = async (id: string, key: string, extra: any = {}) => { const c = await card(id); const v = c.variants.find((x) => x.key === key); return { card: c, variantKey: key, variantLabel: v?.label ?? key, condition: 'NM' as const, qty: 1, unitCost: null, costCurrency: null, ...extra }; };

test('prices: each printing gets its own price from the documented nesting', () => {
  const l = parseLiveCard(furret);
  assert.deepEqual(quotesFor('normal', l).map((q) => [q.source, q.amount]), [['tcgplayer', 0.1], ['cardmarket', 0.05]]);
  assert.deepEqual(quotesFor('reverse', l).map((q) => [q.source, q.amount]), [['tcgplayer', 0.4], ['cardmarket', 0.3]]);
  assert.equal(bestQuote(quotesFor('normal', l), 'cardmarket')!.currency, 'EUR');
});
test('prices: special foils use their own product and never borrow the ordinary price', () => {
  const v = (type: string, foil: string | undefined, tp: number | undefined, p?: any) => ({ type, foil, thirdParty: tp ? { tcgplayer: tp } : undefined, pricing: p ? { tcgplayer: p } : undefined });
  const l = parseLiveCard({ id: 'x', variants_detailed: [v('normal', undefined, 1, usd({ normal: 1, 'reverse-holofoil': 2 })), v('reverse', undefined, 1, usd({ normal: 1, 'reverse-holofoil': 2 })), v('reverse', 'pokeball', 2, usd({ holofoil: 9 })), v('reverse', 'masterball', 3, usd({ holofoil: 90 })), v('holo', 'cosmos', undefined)] });
  assert.equal(quotesFor('reverse', l)[0].amount, 2);
  assert.equal(quotesFor('reverse||||pokeball', l)[0].amount, 9);
  assert.equal(quotesFor('reverse||||masterball', l)[0].amount, 90);
  assert.deepEqual(quotesFor('holo||||cosmos', l), []);
});
test('prices: missing market price stays missing, low and mid are never used instead', () => {
  const l = parseLiveCard({ id: 'x', variants_detailed: [{ type: 'holo', thirdParty: { tcgplayer: 5 }, pricing: { tcgplayer: { unit: 'USD', holofoil: { lowPrice: 30, midPrice: 45, marketPrice: null } } } }] });
  assert.deepEqual(quotesFor('holo', l), []);
});
test('prices: 1st edition and shadowless sharing a product stay apart', () => {
  const p = usd({ '1st-edition-holofoil': 9000, 'unlimited-holofoil': 1200 });
  const l = parseLiveCard({ id: 'base1-4', variants_detailed: [{ type: 'holo', subtype: 'unlimited', thirdParty: { tcgplayer: 1 }, pricing: { tcgplayer: usd({ holofoil: 400 }) } }, { type: 'holo', subtype: 'shadowless', stamp: ['1st-edition'], thirdParty: { tcgplayer: 2 }, pricing: { tcgplayer: p } }, { type: 'holo', subtype: 'shadowless', thirdParty: { tcgplayer: 2 }, pricing: { tcgplayer: p } }] });
  assert.equal(quotesFor('holo|unlimited', l)[0].amount, 400);
  assert.equal(quotesFor('holo|shadowless||1st-edition', l)[0].amount, 9000);
  assert.equal(quotesFor('holo|shadowless', l)[0].amount, 1200);
});
test('prices: placeholder variant IDs do not collapse printings', () => {
  const l = parseLiveCard({ id: 'x', thirdParty: { tcgplayer: 7 }, pricing: { tcgplayer: usd({ holofoil: 5, 'reverse-holofoil': 8 }) }, variants_detailed: [{ type: 'reverse', variantId: 'generated' }, { type: 'holo', variantId: 'generated' }] });
  assert.equal(l.variants.length, 2);
  assert.equal(quotesFor('holo', l)[0].amount, 5); assert.equal(quotesFor('reverse', l)[0].amount, 8);
});

const sm = (over: any = {}) => ({ id: 'sm1-18', name: 'Bounsweet', thirdParty: { tcgplayer: 126889, cardmarket: 295326 }, pricing: { tcgplayer: usd({ normal: 0.05, 'reverse-holofoil': 0.28 }), cardmarket: eur({ trend: 0.06, 'trend-holo': 0.2 }) }, variants_detailed: [{ type: 'normal', size: 'standard', variantId: 'generated' }], ...over });
test('printings: Bounsweet and Torracat offer reverse holo, each with its own price', async () => {
  for (const id of ['sm1-18', 'sm1-25']) assert.deepEqual((await card(id)).variants, [], 'catalog has no printing data');
  const l = parseLiveCard(sm()); assert.deepEqual(l.variants.map((v) => v.key), ['normal', 'reverse']);
  assert.equal(quotesFor('normal', l)[0].amount, 0.05); assert.equal(quotesFor('reverse', l)[0].amount, 0.28); assert.equal(quotesFor('reverse', l)[1].amount, 0.2);
});
test('printings: a placeholder answer with no prices means unknown, not Normal', async () => {
  assert.deepEqual(parseLiveCard(sm({ pricing: null })).variants, []);
  assert.deepEqual(parseLiveCard(sm({ pricing: { tcgplayer: { unit: 'USD', normal: { lowPrice: null, marketPrice: null } } } })).variants, []);
  assert.deepEqual(parseLiveCard(sm({ pricing: { tcgplayer: usd({ holofoil: 4 }) } })).variants.map((v) => v.key), ['holo']);
  const db = await fresh(), c2 = catalog(); await getLive(db, c2, client({ 'sm1-18': sm({ pricing: null }) }), 'en', 'sm1-18');
  assert.deepEqual((await C.getCard(c2, 'en', 'sm1-18'))!.variants, []);
});
test('printings: a priced printing missing from the list is added, special products are left alone', () => {
  const v = (type: string, tp: number, p: any, foil?: string) => ({ type, foil, variantId: 'x' + tp + type, thirdParty: { tcgplayer: tp }, pricing: { tcgplayer: p } });
  const l = parseLiveCard({ id: 'ex11-1', variants_detailed: [v('normal', 1, usd({ normal: 1, 'reverse-holofoil': 3 })), v('reverse', 2, usd({ holofoil: 9, normal: 5 }), 'pokeball')] });
  assert.deepEqual(l.variants.map((x) => x.key), ['normal', 'reverse||||pokeball', 'reverse']); assert.equal(quotesFor('reverse', l)[0].amount, 3);
  assert.deepEqual(parseLiveCard(furret).variants.map((x) => x.key), ['normal', 'reverse']);
});
test('printings: cards the first version may have guessed are flagged once, nothing else changes', async () => {
  const db = await fresh(); const q = { source: 'tcgplayer', amount: 1, currency: 'USD', low: null, updated: null };
  const [a, b, c] = await B.addCopies(db, [await copy('sm1-18', 'normal', { quote: q, unitCost: 2, costCurrency: 'USD' }), await copy('sm1-25', 'reverse'), await copy('swsh3-136', 'normal')]);
  assert.equal(await flagGuessedPrintings(db, cat), 1); assert.equal(await flagGuessedPrintings(db, cat), 0);
  const x = (await B.getItem(db, a))!; assert.deepEqual([x.needsReview, x.variantKey, x.price, x.qty], [true, 'normal', 1, 1]);
  assert.equal((await B.getItem(db, b))!.needsReview, false); assert.equal((await B.getItem(db, c))!.needsReview, false);
  assert.equal((await db.getAllAsync('SELECT * FROM items_backup_v1_0')).length, 3);
});

const hit = (id: string, d: number) => ({ id, d });
test('live scan: frames must agree, and a card is added once until it leaves', () => {
  const d = new Decider(); let t = 1000; const see = (h: any[]) => d.picture(h, (t += 80));
  const a = [hit('a', 0.1), hit('b', 0.3)];
  assert.equal(see(a).do, 'wait'); assert.deepEqual(see(a), { do: 'add', id: 'a' });
  for (let i = 0; i < 40; i++) assert.equal(see(i % 7 ? a : []).do, 'wait');
  t += 3000; for (let i = 0; i < 5; i++) { t += 1500; assert.equal(see(a).do, 'wait', 'slow frames do not add it again'); }
  for (let i = 0; i < 8; i++) see([]); assert.equal(see(a).do, 'wait'); assert.equal(see(a).do, 'add');
  const c = [hit('c', 0.2), hit('b', 0.36)]; assert.equal(see(c).do, 'wait'); assert.equal(see(c).do, 'wait'); assert.deepEqual(see(c), { do: 'add', id: 'c' });
  for (let i = 0; i < 30; i++) assert.equal(see([hit('x' + i, 0.22), hit('y', 0.36)]).do, 'wait');
  for (let i = 0; i < 30; i++) assert.equal(see([hit('z', 0.27)]).do, 'wait');
});
test('live scan: look-alikes are settled by the number, or asked about, never guessed', async () => {
  const cards = [await card('sv03-223'), await card('sv03-125')]; const two = [hit('sv03-223', 0.1), hit('sv03-125', 0.12)];
  let d = new Decider(), t = 0; for (let i = 0; i < 6; i++) assert.equal(d.picture(two, (t += 100)).do, 'wait');
  assert.equal(d.text(readClues(lines(['999/197', 5])), cards, t).do, 'wait');
  assert.deepEqual(d.text(readClues(lines(['125/197', 5])), cards, t), { do: 'add', id: 'sv03-125' });
  for (let i = 0; i < 30; i++) assert.equal(d.picture(two, (t += 100)).do, 'wait');
  d = new Decider(); t = 0; let r: any; for (let i = 0; i < 16; i++) { r = d.picture(two, (t += 100)); if (r.do !== 'wait') break; }
  assert.equal(r.do, 'ask'); assert.deepEqual([...r.ids].sort(), ['sv03-125', 'sv03-223']);
});

test('Japanese scan: the list of stored pictures matches the picture file', async () => {
  const b = readFileSync('assets/fingerprints.bin'); const have = new Set<string>(); let o = 8;
  for (let i = b.readUInt32LE(4); i > 0; i--) { const n = b[o + 1]; if (b[o] === 1) have.add(b.toString('utf8', o + 2, o + 2 + n)); o += 2 + n + 64; }
  const all = await cat.getAllAsync<any>("SELECT id, setId FROM cards WHERE lang='ja'"); assert.ok(have.size > 7000);
  assert.deepEqual(all.filter((c) => have.has(c.id) !== hasPicture(c)), []);
});
// The Gastly a user scanned on January 1, 2027, with the matches the phone gave
const GASTLY = [['SV10-064', 0.155], ['SV5K-046', 0.162], ['SV2P-047', 0.165], ['SV10-058', 0.17], ['S8b-108', 0.172], ['SV2D-054', 0.172]].map(([i, d]) => hit(i as string, d as number));
const rig = async () => {
  const u = await C.unpictured(cat), c = new Careful(); let t = 0; const known = new Map<string, any>();
  const get = async (id: string) => { if (!known.has(id)) known.set(id, await C.getCard(cat, 'ja', id)); return known.get(id); };
  const see = async (h: any[], shape = true) => { if (h[0]) await get(h[0].id); return c.picture(h, (t += 100), shape, (id) => !u.twin(known.get(id))); };
  const read = async (...l: [string, number, number?][]) => { const k = readClues(lines(...l)); const r = await C.identify(cat, k, 'ja'); const near = await Promise.all(c.waitingOn().map(get)); return c.text(judge(r, k, near, r.pool, (x) => u.twin(x)), t, offers(r, k, []).length > 0); };
  return { c, u, get, see, read, skip: (ms: number) => { t += ms; } };
};
const text = (name: string, num: string | null): [string, number, number?][] => [[name, 10, 40], ['HP 70', 12, 30], ['ふいをつく', 250, 30], ...(num ? [[num, 580, 12] as [string, number, number]] : [])];
test('Japanese scan: a card with no stored picture is found by its text, never by a look-alike', async () => {
  const r = await rig(); for (let i = 0; i < 12; i++) assert.equal((await r.see(GASTLY)).do, 'wait', 'a similar picture adds nothing');
  assert.equal((await r.read(...text('ゴース', 'M3 047/080 C'))).do, 'wait', 'one read is not enough');
  assert.deepEqual(await r.read(...text('ゴース', 'M3 047/080 C')), { do: 'add', id: 'M3-047' });
  // Still lying there, with look-alikes coming and going
  for (let i = 0; i < 90; i++) { assert.equal((await r.see(i % 3 ? GASTLY : [hit('SV3a-040', 0.187), hit('SV3-074', 0.19)])).do, 'wait'); if (i % 9 === 0) assert.equal((await r.read(...text('ゴース', '047/080'))).do, 'wait'); }
  // The next card slides in with no gap
  const next = [hit('SV5K-046', 0.16), hit('SV3a-034', 0.18)]; await r.see(next); await r.read(...text('ゴースト', '048/080')); assert.deepEqual(await r.read(...text('ゴースト', '048/080')), { do: 'add', id: 'M3-048' });
  // Away and back: a second copy
  for (let i = 0; i < 12; i++) await r.see([], false); await r.see(next); await r.read(...text('ゴースト', '048/080')); assert.equal((await r.read(...text('ゴースト', '048/080'))).do, 'add');
});
test('Japanese scan: what an unreadable card offers, and a wrong number never picks a look-alike', async () => {
  const r = await rig(); let d: any; for (let i = 0; i < 60; i++) { d = await r.see(GASTLY); assert.equal(d.do, 'wait', 'nothing read yet'); } for (let i = 0; i < 3; i++) await r.read(['ぼやけ', 10]); d = await r.see(GASTLY); assert.equal(d.do, 'wait', 'nothing useful read'); for (let i = 0; i < 2; i++) await r.read(...text('ゴース', null)); d = await r.see(GASTLY); assert.equal(d.do, 'ask');
  const k = readClues(lines(...text('ゴース', null))), m = await C.identify(cat, k, 'ja'); const o = offers(m, k, d.ids); assert.equal(o[0], 'M3-047'); assert.equal(o.length, 8);
  assert.ok((await Promise.all(o.slice(0, 6).map(r.get))).every((c) => c.name === 'ゴース'), 'the name goes above the pictures');
  r.c.hold(o, 6200); for (let i = 0; i < 40; i++) assert.equal((await r.see(GASTLY)).do, 'wait', 'closed without an answer: not asked again');
  // Maschiff is number 47 too, in a set of 71
  const q = await rig(); await q.see(GASTLY); for (const n of ['047/060', '047/071']) for (let i = 0; i < 3; i++) assert.equal((await q.read(...text('ゴース', n))).do, 'wait', n);
});
test('Japanese scan: cards with a stored picture stay quick', async () => {
  const r = await rig(); const all = (await cat.getAllAsync<any>("SELECT id FROM cards WHERE lang='ja' ORDER BY id")).map((x) => x.id); const cards = []; for (let i = 0; i < all.length; i += 60) { const c = await r.get(all[i]); if (hasPicture(c)) cards.push(c); }
  const own = cards.find((c) => !r.u.twin(c)), shared = cards.find((c) => r.u.twin(c) && c.official && /^\d+$/.test(c.num));
  await r.see([hit(own.id, 0.05), hit('x', 0.2)]); assert.deepEqual(await r.see([hit(own.id, 0.05), hit('x', 0.2)]), { do: 'add', id: own.id });
  for (let i = 0; i < 30; i++) assert.equal((await r.see(i % 9 ? [hit(own.id, 0.06)] : [hit('SV5K-046', 0.2)])).do, 'wait', 'glare does not add it twice');
  const q = await rig(); for (let i = 0; i < 5; i++) assert.equal((await q.see([hit(shared.id, 0.05)])).do, 'wait', 'a reprint without a picture could be meant');
  assert.deepEqual(await q.read(...text(shared.name, `${shared.num}/${shared.official}`)), { do: 'add', id: shared.id });
  const s = await rig(); for (let i = 0; i < 4; i++) assert.equal((await s.see([hit(own.id, 0.15)])).do, 'wait'); assert.deepEqual(await s.read(...text(own.name, null)), { do: 'add', id: own.id }, 'a fair picture plus its name');
});
test('Japanese scan: text from every kind of card finds it, and never a wrong one', async () => {
  const r = await rig(); const rows = (await cat.getAllAsync<any>("SELECT c.id,c.name,c.num,c.setId,s.official FROM cards c JOIN sets s ON s.lang=c.lang AND s.id=c.setId WHERE c.lang='ja' AND s.official > 0 AND s.release > '2016-12' AND c.num GLOB '[0-9]*' ORDER BY c.id")).filter((c) => !hasPicture(c));
  let n = 0, right = 0, wrong = 0, glued = 0; const miss: string[] = [];
  for (let i = 0; i < rows.length; i += 17) { const c = rows[i]; n++; for (const [name, num] of [[c.name, `${c.setId} ${c.num}/${String(c.official).padStart(3, '0')} C`], [`たね${c.name}`, `${c.setId}${c.num}/${String(c.official).padStart(3, '0')}C`]]) { const q = await rig(); await q.see(GASTLY); await q.read(...text(name, num)); const d: any = await q.read(...text(name, num)); if (d.do === 'add') { if (d.id === c.id) name === c.name ? right++ : glued++; else { wrong++; miss.push(`${c.id}>${d.id}`); } } else if (name === c.name) miss.push(c.id + d.do); } }
  console.log(`   Japanese cards without a picture ${n}: clean text ${right}, text run together ${glued}, wrong ${wrong}`, miss.slice(0, 12).join(' ')); assert.equal(wrong, 0); assert.ok(right / n > 0.93);
});

test('search: number, set size, name, padding, Japanese by English name', async () => {
  assert.equal(numKey('TG05'), 'TG5'); assert.equal(numKey('006'), '6'); assert.equal(numKey('100'), '100');
  assert.deepEqual(parseQuery('Charizard 223/197'), { name: 'Charizard', num: '223', denom: '197' });
  let r = await C.search(cat, 'Charizard 223/197', 'en'); assert.equal(r.cards.length, 1); assert.equal(r.cards[0].setName, 'Obsidian Flames');
  r = await C.search(cat, '6/165', 'en'); assert.ok(r.cards.some((c) => c.name === 'Charizard ex')); assert.ok(r.cards.every((c) => c.official === 165));
  r = await C.search(cat, 'charizard 223/999', 'en'); assert.ok(r.warning && r.cards.length);
  r = await C.search(cat, 'ho-oh', 'en'); assert.ok(r.cards.length > 5 && r.cards.every((c) => /ho.oh/i.test(c.name)));
  r = await C.search(cat, 'Porygon2', 'en'); assert.ok(r.cards.length && r.cards.every((c) => /porygon2/i.test(c.name)));
  r = await C.search(cat, 'charizard', 'ja'); assert.ok(r.cards.length > 10 && r.cards.some((c) => c.name.includes('リザードン')));
  r = await C.search(cat, 'リザードン', 'ja'); assert.ok(r.cards.length > 10);
  r = await C.search(cat, "%' OR 1=1", 'en'); assert.equal(r.cards.length, 0);
  assert.equal((await C.search(cat, '223/201', 'en')).cards.some((c) => c.official !== 201 ), (await C.search(cat, '223/201', 'en')).warning !== null);
});

test('scan: clean read is confident, wrong name is not, promo and Japanese work', async () => {
  let m = await C.identify(cat, readClues(lines(['Stage 2', 0], ['Charizard ex', 10, 40], ['HP 330', 10], ['Burning Darkness 180+', 300], ['Illus. AKIRA EGAWA', 560], ['G OBF EN 223/197', 580])), 'en');
  assert.equal(m.confident, true); assert.equal(m.matches[0].card.id, 'sv03-223');
  m = await C.identify(cat, readClues(lines(['Charlzard ex', 10, 40], ['HP 330', 10], ['22З/197', 570], ['2Z3/197', 580], ['I25/197', 590])), 'en');
  assert.equal(m.matches[0].card.name, 'Charizard ex');
  m = await C.identify(cat, readClues(lines(['Completely Else', 10, 40], ['223/197', 580])), 'en');
  assert.equal(m.confident, false);
  m = await C.identify(cat, readClues(lines(['リザードンex', 10, 40], ['SV2a 006/165 RR', 580])), 'ja');
  assert.equal(m.matches[0].card.num, '006'); assert.equal(m.matches[0].card.setId.toLowerCase(), 'sv2a');
  m = await C.identify(cat, readClues(lines(['blurry', 10], ['nothing here', 200])), 'en'); assert.equal(m.confident, false);
});
test('scan: 95%+ of real cards are found from name and number, and confident answers are right', async () => {
  const rows = await cat.getAllAsync<any>("SELECT c.id, c.name, c.num, s.official, s.abbr FROM cards c JOIN sets s ON s.lang=c.lang AND s.id=c.setId WHERE c.lang='en' AND s.release > '2003' AND s.official IS NOT NULL AND c.num GLOB '[0-9]*' ORDER BY c.id");
  let hit = 0, n = 0, sure = 0, wrong = 0;
  for (let i = 0; i < rows.length; i += 41) {
    const r = rows[i]; n++;
    const m = await C.identify(cat, readClues(lines(['Basic', 0], [r.name, 10, 40], ['90 HP', 10], [`${r.num}/${r.official}`, 580])), 'en');
    if (m.matches[0]?.card.id === r.id) hit++;
    if (m.confident) { sure++; if (m.matches[0].card.id !== r.id) wrong++; }
  }
  console.log(`   scanned ${n}: top match right ${hit}, confident ${sure}, confident but wrong ${wrong}`);
  assert.ok(hit / n >= 0.95); assert.equal(wrong, 0);
  // One misread character in the name, then one misread digit in the number
  let seed = 7; const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k; let bad = 0, found = 0, t = 0;
  for (let i = 5; i < rows.length; i += 41) {
    const r = rows[i]; const digit = i % 2 === 0; const at = rnd(r.name.length); t++;
    const name = digit ? r.name : r.name.slice(0, at) + 'x' + r.name.slice(at + 1); const d = rnd(r.num.length);
    const num = digit ? r.num.slice(0, d) + rnd(10) + r.num.slice(d + 1) : r.num;
    const m = await C.identify(cat, readClues(lines([name, 10, 40], ['90 HP', 10], [`${num}/${r.official}`, 580])), 'en');
    if (m.matches.some((x) => x.card.id === r.id)) found++; if (m.confident && m.matches[0].card.id !== r.id) bad++;
  }
  console.log(`   misread ${t}: right card offered ${found}, confident but wrong ${bad}`);
});

test('binder: repeat purchases keep their own cost', async () => {
  const db = await fresh();
  await B.addCopies(db, [await copy('sv03-223', 'holo', { unitCost: 50, costCurrency: 'USD' })]);
  await B.addCopies(db, [await copy('sv03-223', 'holo', { unitCost: 80, costCurrency: 'USD', qty: 2 })]);
  const [i] = await B.listItems(db); assert.equal(i.qty, 3);
  await B.setManualPrice(db, i.id, { amount: 100, currency: 'USD' });
  const p = summarize(await B.listItems(db), await B.listLots(db));
  assert.equal(p.totals[0].cost, 210); assert.equal(p.totals[0].value, 300);
  assert.equal(await B.changeQty(db, i.id, 1), 'ok'); assert.equal(await B.changeQty(db, i.id, -1), 'ok');
  assert.equal(summarize(await B.listItems(db), await B.listLots(db)).totals[0].cost, 210);
  await assert.rejects(async () => B.addCopies(db, [await copy('sv03-223', 'holo', { qty: 0.5 })]));
  assert.equal((await B.listItems(db))[0].qty, 3);
});
test('binder: last copy is never removed by the minus button', async () => {
  const db = await fresh(); const [id] = await B.addCopies(db, [await copy('sv03-223', 'holo')]);
  assert.equal(await B.changeQty(db, id, -1), 'last'); assert.equal((await B.getItem(db, id))!.qty, 1);
});
test('binder: editing into an existing entry combines them and drops the wrong printing price', async () => {
  const db = await fresh(); const q = { source: 'tcgplayer', amount: 5, currency: 'USD', low: null, updated: null };
  const [a, b] = await B.addCopies(db, [await copy('swsh3-136', 'normal', { quote: q, unitCost: 1, costCurrency: 'USD' }), await copy('swsh3-136', 'reverse', { quote: { ...q, amount: 9 }, qty: 2 })]);
  const id = await B.editItem(db, a, { variantKey: 'reverse', variantLabel: 'Reverse Holo', condition: 'NM', grader: '', grade: '', location: 'Box 1', notes: null });
  assert.equal(id, b); const all = await B.listItems(db); assert.equal(all.length, 1); assert.equal(all[0].qty, 3); assert.equal(all[0].price, 9); assert.equal(all[0].location, 'Box 1');
  await B.editItem(db, b, { variantKey: 'normal', variantLabel: 'Normal', condition: 'NM', grader: '', grade: '', location: null, notes: null });
  assert.equal((await B.getItem(db, b))!.price, null);
});
test('binder: graded cards never take a raw market price', async () => {
  const db = await fresh(); const [id] = await B.addCopies(db, [await copy('sv03-223', 'holo', { grader: 'PSA', grade: '10', quote: { source: 'tcgplayer', amount: 100, currency: 'USD', low: null, updated: null } })]);
  assert.equal((await B.getItem(db, id))!.price, null);
});

test('refresh: updates, keeps last price when none is offered, keeps on failure, never changes typed prices', async () => {
  const db = await fresh(); const q = { source: 'tcgplayer', amount: 7, currency: 'USD', low: null, updated: null };
  const [a, b, c, d] = await B.addCopies(db, [await copy('swsh3-136', 'reverse'), await copy('sv03-223', 'holo', { quote: q }), await copy('sv03-125', 'holo', { quote: q }), await copy('base1-4', 'holo|unlimited', { manual: { amount: 150, currency: 'USD', note: 'card show' } })]);
  const api = { 'swsh3-136': furret, 'sv03-223': { id: 'sv03-223', name: 'Charizard ex', variants_detailed: [{ type: 'holo', thirdParty: { tcgplayer: 1 }, pricing: { tcgplayer: null, cardmarket: null } }] }, 'sv03-125': 'down' };
  const log: string[] = []; const r = await refreshAll(db, cat, client(api, log), 'tcgplayer');
  assert.deepEqual({ u: r.updated, k: r.kept, f: r.failed, m: r.manual }, { u: 1, k: 1, f: 1, m: 1 });
  assert.equal((await B.getItem(db, a))!.price, 0.4);
  const kept = (await B.getItem(db, b))!; assert.equal(kept.price, 7); assert.equal(kept.priceMissing, true);
  assert.equal((await B.getItem(db, c))!.price, 7);
  assert.equal((await B.getItem(db, d))!.price, 150);
  assert.equal(log.some((u) => u.includes('base1-4')), true, 'a typed card is still looked up for its price history');
  assert.equal((await B.priceHistory(db, 'swsh3-136', 'en', 'reverse', 'tcgplayer')).length, 1);
  assert.equal((await B.valueHistory(db, 'USD')).length, 1);
});
test('typed price survives a failed or empty return to market', async () => {
  const db = await fresh(); const [id] = await B.addCopies(db, [await copy('swsh3-136', 'reverse', { manual: { amount: 150, currency: 'USD', note: 'verified' } })]);
  const it = async () => (await B.getItem(db, id))!;
  assert.equal(await returnToMarket(db, cat, client({ 'swsh3-136': 'down' }), await it(), 'tcgplayer'), 'offline'); assert.equal((await it()).manualNote, 'verified');
  assert.equal(await returnToMarket(db, cat, client({}), await it(), 'tcgplayer'), 'none'); assert.equal((await it()).price, 150);
  assert.equal(await returnToMarket(db, cat, client({ 'swsh3-136': furret }), await it(), 'tcgplayer'), 'done'); assert.equal((await it()).price, 0.4);
});
test('offline: saved prices are used and nothing throws', async () => {
  const db = await fresh(); await getLive(db, cat, client({ 'swsh3-136': furret }), 'en', 'swsh3-136');
  const r = await getLive(db, cat, client({ 'swsh3-136': 'down' }), 'en', 'swsh3-136', true); assert.equal(r.state, 'saved'); assert.ok(r.live);
});
test('network: retries server trouble, not 404, and caps parallel requests', async () => {
  let n = 0; const c = new Client((async () => new Response('{"ok":1}', { status: ++n < 3 ? 503 : 200 })) as any, 0, 4, 1000, 1); assert.deepEqual(await c.json('/x'), { ok: 1 }); assert.equal(n, 3);
  n = 0; const c2 = new Client((async () => { n++; return new Response('', { status: 404 }); }) as any, 0, 4, 1000, 1); assert.equal(await c2.card('en', 'x'), null); assert.equal(n, 1);
  let live = 0, max = 0; const c3 = new Client((async () => { max = Math.max(max, ++live); await new Promise((r) => setTimeout(r, 5)); live--; return new Response('{}'); }) as any, 0, 4, 1000, 1);
  await Promise.all(Array.from({ length: 30 }, () => c3.json('/y'))); assert.equal(max, 4);
});
test('new sets can be added without an app update, digital sets are skipped', async () => {
  const c2 = catalog();
  const api = { sets: [{ id: 'zz1', name: 'New Set', cardCount: { total: 1 } }, { id: 'A9', name: 'Pocket', cardCount: { total: 5 } }], zz1: { id: 'zz1', name: 'New Set', releaseDate: '2027-02-01', serie: { id: 'zz', name: 'Z' }, cardCount: { official: 1 }, cards: [{ id: 'zz1-001', localId: '001', name: 'Testmon' }] }, A9: { id: 'A9', serie: { id: 'tcgp' }, cards: [{ id: 'A9-1', localId: '1', name: 'P' }] } };
  assert.deepEqual(await checkNewSets(c2, client(api), 'en'), { sets: 1, cards: 1 });
  assert.equal((await C.search(c2, 'testmon 1/1', 'en')).cards[0].setName, 'New Set');
  assert.deepEqual(await checkNewSets(c2, client(api), 'en'), { sets: 0, cards: 0 });
});

for (const v of [0, 1, 2, 3]) test(`migration: database version ${v} moves over with nothing lost`, async () => {
  const f = temp(); const db = open(f);
  if (v < 2) await db.execAsync(`CREATE TABLE binder (rowId INTEGER PRIMARY KEY, cardId TEXT, name TEXT, setName TEXT, number TEXT, printing TEXT, condition TEXT, marketPrice REAL, qty INTEGER, image TEXT); INSERT INTO binder VALUES (1,'sv03-223','Charizard ex','Obsidian Flames','223/197','holofoil','DMG',70,3,''),(2,'swsh3-136','Furret','DA','136/189','weird','NM',1,2,'')`);
  else await db.execAsync(`CREATE TABLE binder (rowId INTEGER PRIMARY KEY, cardId TEXT, language TEXT, name TEXT, setName TEXT, ${v === 2 ? 'number' : 'numberDisplay'} TEXT, ${v === 2 ? 'variant' : 'variantId'} TEXT, condition TEXT, marketPrice REAL, priceCurrency TEXT, priceSource TEXT, purchasePrice REAL, purchaseCurrency TEXT, acquiredAt TEXT, qty INTEGER);
    INSERT INTO binder VALUES (1,'sv03-223','en','Charizard ex','Obsidian Flames','223/197','holofoil','DM',150,'USD','manual',60,'USD','2026-01-02',3),(2,'swsh3-136','en','Furret','DA','136/189','weird','NM',1,'USD','tcgdex:tcgplayer',NULL,NULL,NULL,2)`);
  await db.execAsync(`PRAGMA user_version = ${v}`);
  assert.equal((await migrate(db)).moved, 2); assert.equal((await migrate(db)).moved, 0);
  const items = await B.listItems(db); const z = items.find((i) => i.cardId === 'sv03-223')!;
  assert.equal(z.qty, 3); assert.equal(z.condition, 'DMG'); assert.equal(z.variantKey, 'holo'); assert.equal(z.num, '223'); assert.equal(z.needsReview, true);
  assert.equal(z.price, v < 2 ? null : 150); if (v >= 2) assert.equal((await B.listLots(db, z.id))[0].unitCost, 60);
  assert.equal(items.find((i) => i.cardId === 'swsh3-136')!.variantKey, 'unknown');
  assert.equal((await db.getAllAsync(`SELECT * FROM binder_backup_v${v}`)).length, 2);
});
test('migration: a newer database is refused, a failed one leaves the old data alone', async () => {
  const db = open(temp()); await db.execAsync('PRAGMA user_version = 9'); await assert.rejects(migrate(db), /newer version/);
  const d2 = open(temp()); await d2.execAsync("CREATE TABLE binder (cardId TEXT, qty INTEGER, name TEXT); INSERT INTO binder VALUES ('a-1',1,'A'); CREATE TABLE binder_backup_v0 (x)");
  await assert.rejects(migrate(d2)); assert.equal((await d2.getAllAsync('SELECT * FROM binder')).length, 1); assert.equal((await d2.getFirstAsync<any>('PRAGMA user_version')).user_version, 0);
});

test('backup: full round trip, damaged files change nothing', async () => {
  const db = await fresh();
  await B.addCopies(db, [await copy('sv03-223', 'holo', { unitCost: 50, costCurrency: 'USD', manual: { amount: 99, currency: 'USD', note: 'n' }, location: 'Binder 2' }), await copy('swsh3-136', 'reverse', { qty: 4 }), await copy('base1-4', 'holo|unlimited', { grader: 'PSA', grade: '9' })]);
  const c = await card('swsh3-136'); await B.addWish(db, { cardId: c.id, lang: 'en', variantKey: 'normal', variantLabel: 'Normal', target: 1, currency: 'USD', name: c.name, setName: c.setName, num: c.num, official: c.official, setId: c.setId, serieId: c.serieId, price: null, priceCurrency: null });
  await B.snapshot(db); const text = await buildBackup(db);
  const d2 = await fresh(); await B.addCopies(d2, [await copy('sv03-125', 'holo')]); await restoreBackup(d2, readBackup(text));
  const strip = (s: string) => { const o = JSON.parse(s); delete o.savedAt; o.lots.forEach((l: any) => delete l.id); return o; };
  assert.deepEqual(strip(await buildBackup(d2)), strip(text));
  for (const q of [0.5, 0, -1, '2']) { const o = JSON.parse(text); o.lots[0].qty = q; assert.throws(() => readBackup(JSON.stringify(o)), /Nothing was changed/); }
  assert.throws(() => readBackup('hello')); assert.throws(() => readBackup('{"app":"other"}'));
});
test('csv: own export imports back exactly, formulas are defused', async () => {
  const db = await fresh(); await B.addCopies(db, [await copy('sv03-223', 'holo', { unitCost: 50.5, costCurrency: 'USD', qty: 2, notes: '=1+1, "hi"\nx' }), await copy('swsh3-136', 'reverse', { condition: 'LP' }), await copy('base1-4', 'holo|unlimited', { grader: 'PSA', grade: '9' })]);
  const csv = await buildCsv(db); assert.ok(csv.includes(`'=1+1`));
  const plan = await planImport(cat, csv); assert.deepEqual([plan.copies.length, plan.unmatched.length, plan.unsure], [3, 0, 0]);
  const d2 = await fresh(); await runImport(d2, plan); const key = (i: any) => [i.cardId, i.variantKey, i.condition, i.grader, i.grade, i.qty].join();
  assert.deepEqual((await B.listItems(d2)).map(key).sort(), (await B.listItems(db)).map(key).sort());
});
test('csv: imports from another app, listing what it cannot match', async () => {
  const csv = toCsv([['Portfolio Name', 'Category', 'Set', 'Product Name', 'Card Number', 'Rarity', 'Variance', 'Grade', 'Card Condition', 'Average Cost Paid', 'Quantity', 'Date Added'],
    ['Main', 'Pokemon', 'Obsidian Flames', 'Charizard ex', '223/197', 'SIR', 'Holofoil', 'Ungraded', 'Near Mint', '$1,050.00', '2', '2026-02-03'], ['Main', 'Pokemon', 'Darkness Ablaze', 'Furret', '136/189', 'U', 'Reverse Holofoil', 'Ungraded', 'Lightly Played', '', '1', ''],
    ['Main', 'Pokemon', 'Base Set', 'Charizard', '4/102', 'R', 'Holofoil', 'PSA 9', '', '500', '1', ''], ['Main', 'Magic', 'X', 'Bolt', '1', '', '', '', '', '', '1', ''], ['Main', 'Pokemon', 'X', 'Fakemon', '1/999', '', '', '', '', '', '1', ''], ['Main', 'Pokemon', 'Obsidian Flames', 'Charizard ex', '223/197', '', '', '', '', '', '1.5', '']]);
  const p = await planImport(cat, csv);
  assert.equal(p.copies.length, 3); assert.equal(p.copies[0].unitCost, 1050); assert.equal(p.copies[0].variantKey, 'holo'); assert.equal(p.copies[1].variantKey, 'reverse'); assert.equal(p.copies[1].condition, 'LP'); assert.equal(p.copies[2].grader, 'PSA');
  assert.equal(p.unmatched.length, 1); assert.equal(p.problems.length, 2);
});
test('money: currencies stay apart, amounts parse safely', async () => {
  const db = await fresh(); await B.addCopies(db, [await copy('sv03-223', 'holo', { manual: { amount: 100, currency: 'USD' } }), await copy('swsh3-136', 'reverse', { manual: { amount: 5000, currency: 'JPY' } })]);
  assert.deepEqual(summarize(await B.listItems(db), []).totals.map((t) => [t.currency, t.value]).sort(), [['JPY', 5000], ['USD', 100]]);
  assert.equal(money(1234.5, 'USD'), '$1,234.50'); assert.equal(money(5000, 'JPY'), '¥5,000'); assert.equal(money(null, 'USD'), 'No price');
  assert.equal(parseAmount('12,50'), 12.5); assert.equal(parseAmount('$1,234.50'), 1234.5); assert.equal(parseAmount('abc'), undefined); assert.equal(parseAmount(''), null); assert.equal(parseAmount('1,200'), 1200);
  assert.deepEqual(parseCsv('a;b\n1;"x;y"'), [['a', 'b'], ['1', 'x;y']]); assert.equal(readImport('foo\nbar').rows.length, 0);
  assert.equal(matchPrinting('Holofoil', (await card('sv03-223')).variants)?.key, 'holo');
});
test('scale: 3,000 entries list and total quickly', async () => {
  const db = await fresh(); const rows = await cat.getAllAsync<any>("SELECT id FROM cards WHERE lang='en' LIMIT 3000"); const base = await copy('sv03-223', 'holo');
  await B.addCopies(db, rows.map((r) => ({ ...base, card: { ...base.card, id: r.id } }))); 
  // Best of three: a shared build computer can stall for a moment, which says nothing about this code
  let ms = Infinity; for (let i = 0; i < 3; i++) { const t = Date.now(); assert.equal((await B.snapshot(db)).cards, 3000); ms = Math.min(ms, Date.now() - t); }
  console.log(`   3000 cards in ${ms} ms`); assert.ok(ms < 1000);
});

const k = (cardId: string, variantKey: string, condition: any = 'NM', grader = '', grade = '') => ({ cardId, lang: 'en' as const, variantKey, condition, grader, grade });
const mq = { source: 'tcgplayer' as const, amount: 5, currency: 'USD' as const, low: null, updated: null };
test('looked-up prices: only the matching printing and condition changes, and updates leave it alone', async () => {
  const db = await fresh(); const [nm, lp, rev] = await B.addCopies(db, [await copy('swsh3-136', 'normal', { quote: mq }), await copy('swsh3-136', 'normal', { quote: mq, condition: 'LP' }), await copy('swsh3-136', 'reverse', { quote: mq, condition: 'LP' })]);
  assert.equal(await B.saveCheck(db, k('swsh3-136', 'normal', 'LP'), { source: 'ebay', amount: 3, currency: 'USD', use: true }), true);
  const price = async (id: number) => (await B.getItem(db, id))!.price;
  assert.deepEqual([await price(nm), await price(lp), await price(rev)], [5, 3, 5]); assert.equal((await B.getItem(db, lp))!.priceSource, 'checked-ebay');
  await refreshAll(db, cat, client({ 'swsh3-136': furret }), 'tcgplayer'); assert.deepEqual([await price(nm), await price(lp), await price(rev)], [0.1, 3, 0.4]);
  assert.equal(await B.saveCheck(db, k('swsh3-136', 'normal', 'HP'), { source: 'tcgplayer', amount: 1, currency: 'USD', use: true }), false);
  assert.equal(await B.saveCheck(db, k('swsh3-136', 'normal', 'LP'), { source: 'tcgplayer', amount: 9, currency: 'USD', use: false }), false); assert.equal(await price(lp), 3);
  assert.equal((await B.listChecks(db, 'swsh3-136', 'en', 'normal')).length, 3);
  for (const amount of [0, -1, NaN]) await assert.rejects(B.saveCheck(db, k('swsh3-136', 'normal'), { source: 'ebay', amount, currency: 'USD', use: true }));
  await assert.rejects(B.saveCheck(db, k('swsh3-136', 'unknown'), { source: 'ebay', amount: 1, currency: 'USD', use: true }));
});
test('looked-up prices: a new copy uses the newest one with its real date, a typed price or an existing entry does not change', async () => {
  const db = await fresh(); const use = { source: 'tcgplayer' as const, currency: 'USD', use: true };
  await B.saveCheck(db, k('swsh3-136', 'reverse', 'LP'), { ...use, amount: 1 }, '2026-10-01T00:00:00.000Z'); await B.saveCheck(db, k('swsh3-136', 'reverse', 'LP'), { ...use, amount: 2 }, '2026-11-01T00:00:00.000Z');
  await B.saveCheck(db, k('swsh3-136', 'normal', 'NM', 'PSA', '10'), { source: 'ebay', currency: 'USD', use: true, amount: 40 });
  const [a, g, t] = await B.addCopies(db, [await copy('swsh3-136', 'reverse', { quote: mq, condition: 'LP' }), await copy('swsh3-136', 'normal', { grader: 'PSA', grade: '10' }), await copy('swsh3-136', 'normal', { quote: mq, condition: 'HP', manual: { amount: 7, currency: 'USD' } })]);
  const i = (await B.getItem(db, a))!; assert.deepEqual([i.price, i.priceUpdatedAt], [2, '2026-11-01T00:00:00.000Z']); assert.equal((await B.getItem(db, g))!.price, 40);
  await B.saveCheck(db, k('swsh3-136', 'normal', 'HP'), { ...use, amount: 1, use: false }); await B.addCopies(db, [await copy('swsh3-136', 'normal', { condition: 'HP' })]); assert.equal((await B.getItem(db, t))!.price, 7);
  await returnToMarket(db, cat, client({ 'swsh3-136': furret }), i, 'tcgplayer'); await B.addCopies(db, [await copy('swsh3-136', 'reverse', { condition: 'LP' })]); assert.equal((await B.getItem(db, a))!.price, 0.4, 'going back to market sticks');
});
test('looked-up prices: editing the card or the record never leaves the wrong price behind', async () => {
  const db = await fresh(); const use = { source: 'ebay' as const, currency: 'USD', use: true }; const [a] = await B.addCopies(db, [await copy('swsh3-136', 'normal', { quote: mq, condition: 'LP' })]);
  const e = (condition: any) => B.editItem(db, a, { variantKey: 'normal', variantLabel: 'Normal', condition, grader: '', grade: '', location: null, notes: null }); const price = async () => (await B.getItem(db, a))!.price;
  await B.saveCheck(db, k('swsh3-136', 'normal', 'LP'), { ...use, amount: 3 }); await B.saveCheck(db, k('swsh3-136', 'normal', 'HP'), { ...use, amount: 1 });
  await e('HP'); assert.equal(await price(), 1); await e('NM'); assert.equal(await price(), null); await e('LP'); assert.equal(await price(), 3);
  await B.setManualPrice(db, a, { amount: 8, currency: 'USD' }); await e('HP'); assert.equal(await price(), 8, 'a typed price stays with the card'); await e('LP');
  await B.saveCheck(db, k('swsh3-136', 'normal', 'LP'), { ...use, amount: 4 }); const [n, o] = (await B.listChecks(db, 'swsh3-136', 'en', 'normal')).filter((c) => c.condition === 'LP');
  await B.editCheck(db, n.id, { amount: 4.5, currency: 'USD', condition: 'LP' }); assert.equal(await price(), 4.5);
  await B.deleteCheck(db, n.id); assert.equal(await price(), 3); await B.deleteCheck(db, o.id); assert.equal(await price(), null);
  await B.setManualPrice(db, a, { amount: 8, currency: 'USD' }); await B.saveCheck(db, k('swsh3-136', 'normal', 'LP'), { ...use, use: false, amount: 2 }); await B.deleteCheck(db, (await B.listChecks(db, 'swsh3-136', 'en', 'normal'))[0].id); assert.equal(await price(), 8);
});
test('looked-up prices: backups carry them, and older backups still restore', async () => {
  const db = await fresh(); await B.addCopies(db, [await copy('swsh3-136', 'normal', { condition: 'LP' })]); await B.saveCheck(db, k('swsh3-136', 'normal', 'LP'), { source: 'ebay', amount: 3, currency: 'USD', use: true }); await B.setSetting(db, 'pendingCheck', '{}');
  const text = await buildBackup(db); const d2 = await fresh(); await restoreBackup(d2, readBackup(text)); assert.equal((await B.listChecks(d2, 'swsh3-136', 'en', 'normal'))[0].amount, 3); assert.equal((await B.listItems(d2))[0].price, 3); assert.equal(await B.getSetting(d2, 'pendingCheck'), null);
  const o = JSON.parse(text); o.checks[0].amount = -1; assert.throws(() => readBackup(JSON.stringify(o)), /Nothing was changed/); delete o.checks; o.version = 4; await restoreBackup(d2, readBackup(JSON.stringify(o))); assert.equal((await B.listItems(d2)).length, 1);
});
test('migration: a version 1.2 collection is copied first and comes through unchanged', async () => {
  const db = await fresh(); await B.addCopies(db, [await copy('sv03-223', 'holo', { unitCost: 50, costCurrency: 'USD', manual: { amount: 99, currency: 'USD', note: 'n' } }), await copy('swsh3-136', 'reverse', { qty: 4 })]);
  await db.execAsync('DROP TABLE checks; PRAGMA user_version = 4'); const items = await B.listItems(db), lots = await B.listLots(db);
  assert.deepEqual(await migrate(db), { moved: 0 }); assert.deepEqual(await B.listItems(db), items); assert.deepEqual(await B.listLots(db), lots);
  assert.equal((await db.getAllAsync('SELECT * FROM items_backup_v4')).length, 2); assert.equal((await db.getAllAsync('SELECT * FROM lots_backup_v4')).length, 2);
  await B.saveCheck(db, k('swsh3-136', 'reverse'), { source: 'ebay', amount: 1, currency: 'USD', use: true }); assert.deepEqual(await migrate(db), { moved: 0 });
});
test('links: TCGplayer opens the exact card, printing and condition, or searches', async () => {
  assert.equal(tcgplayerUrl(await card('sm1-25'), 'reverse', 'LP'), 'https://www.tcgplayer.com/product/126896?Language=English&Printing=Reverse%20Holofoil&Condition=Lightly%20Played');
  assert.equal(tcgplayerUrl(await card('swsh3-136'), 'normal'), 'https://www.tcgplayer.com/product/219333?Language=English&Printing=Normal');
  const c = await card('swsh3-136'); const special = { ...c, variants: [...c.variants, { t: 'reverse', f: 'pokeball', key: 'reverse||||pokeball', label: 'x' }] };
  assert.match(tcgplayerUrl(special, 'reverse||||pokeball', 'DMG'), /search\/pokemon\/product\?productLineName=pokemon&q=Furret%20136%2F189$/, 'a special foil never opens the ordinary page');
  assert.match(tcgplayerUrl({ ...c, variants: [], tp: null }, 'normal'), /search/);
});

test('opening the app: only cards not checked in 12 hours are fetched, and dates stay true', async () => {
  const db = await fresh(); const api = { 'swsh3-136': furret }; const [a, , typed] = await B.addCopies(db, [await copy('swsh3-136', 'normal'), await copy('swsh3-136', 'reverse', { grader: 'PSA', grade: '9' }), await copy('swsh3-136', 'reverse', { manual: { amount: 9, currency: 'USD' } })]);
  const log: string[] = []; const c = client(api, log); const start = async () => { log.length = 0; const r = await refreshAll(db, cat, c, 'tcgplayer', undefined, false); return [r.fetched, log.length]; };
  assert.deepEqual(await start(), [1, 1]); const i = (await B.getItem(db, a))!; assert.equal(i.price, 0.1);
  assert.deepEqual(await start(), [0, 0]); assert.equal((await B.getItem(db, a))!.priceCheckedAt, i.priceCheckedAt, 'a skipped card is not marked as checked');
  await db.runAsync('UPDATE card_cache SET fetchedAt = fetchedAt - ?', [13 * 3_600_000]); assert.deepEqual(await start(), [1, 1]); assert.equal((await B.getItem(db, typed))!.price, 9);
  assert.equal((await refreshAll(db, cat, c, 'tcgplayer')).fetched, 1, 'the button always checks');
  const [n] = await B.addCopies(db, [await copy('swsh3-136', 'reverse')]); if ((await B.getItem(db, n))!.priceBasis !== 'manual') assert.fail('merged with the typed entry');
  const [lp] = await B.addCopies(db, [await copy('swsh3-136', 'reverse', { condition: 'LP' })]); await start(); assert.equal(log.length, 0); assert.equal((await B.getItem(db, lp))!.price, 0.4, 'a never-priced card is filled from the saved prices');
});
test('opening the app: changing the price source takes effect, and offline gives up quickly without losing prices', async () => {
  const db = await fresh(); const [a] = await B.addCopies(db, [await copy('swsh3-136', 'normal')]); await refreshAll(db, cat, client({ 'swsh3-136': furret }), 'tcgplayer', undefined, false);
  await refreshAll(db, cat, client({ 'swsh3-136': furret }), 'cardmarket', undefined, false); assert.equal((await B.getItem(db, a))!.currency, 'EUR'); const price = (await B.getItem(db, a))!.price;
  const ids = (await cat.getAllAsync<{ id: string }>("SELECT id FROM cards WHERE lang='en' AND id LIKE 'sm1-%' LIMIT 60")).map((r) => r.id); for (const id of ids) await B.addCopies(db, [await copy(id, 'normal')]);
  await db.runAsync('UPDATE card_cache SET fetchedAt = 0'); let tries = 0, first = 0; const { Client } = await import('../src/services/tcgdex'); const off = new Client((async () => { tries++; throw new TypeError('offline'); }) as any, 0, 4, 1000, 1);
  const r = await refreshAll(db, cat, off, 'cardmarket', undefined, false, () => { first ||= tries; }); assert.ok(first > 0 && first <= 12, `told after ${first}`); assert.ok(tries <= 24, `${tries} tries`); assert.equal(r.failed, 61); assert.equal((await B.getItem(db, a))!.price, price);
});

test('grid: only a played raw card at the general price is labelled as a market price', () => {
  const i = (o: object) => isGeneralPrice({ price: 1, priceBasis: 'market', condition: 'LP', grader: '', ...o } as any);
  assert.deepEqual([i({}), i({ condition: 'NM' }), i({ priceBasis: 'manual' }), i({ grader: 'PSA' }), i({ price: null })], [true, false, false, false, false]);
});

test('inspect: only holo and reverse printings shine, and an unknown printing never does', () => {
  assert.deepEqual(['holo', 'holo|||1st-edition', 'reverse', 'reverse||||pokeball', 'normal', 'normal|||1st-edition', 'unknown', ''].map(foilOf), ['holo', 'holo', 'reverse', 'reverse', null, null, null, null]);
});

test('opening the app: a card with a typed price gets market history and keeps its price', async () => {
  const db = await fresh(); const [a] = await B.addCopies(db, [await copy('swsh3-136', 'normal', { manual: { amount: 9, currency: 'USD' } }), await copy('sm1-18', 'normal', { grader: 'PSA', grade: '9' })]); const before = await B.getItem(db, a);
  const log: string[] = []; const r = await refreshAll(db, cat, client({ 'swsh3-136': furret }, log), 'tcgplayer', undefined, false);
  assert.deepEqual([r.manual, r.updated, r.failed, log.length], [1, 0, 0, 1], 'a graded card is not looked up'); assert.deepEqual(await B.getItem(db, a), before);
  assert.deepEqual((await B.priceHistory(db, 'swsh3-136', 'en', 'normal', 'tcgplayer')).map((h) => [h.day, h.amount]), [[B.today(), 0.1]]);
});
test('opening the app: every day gets its own check, even within 12 hours', () => {
  const h = (n: number) => freshSince(new Date(2026, 11, 28, n)); const at = (d: number, n: number) => new Date(2026, 11, d, n).getTime();
  assert.equal(h(7), at(28, 0), 'last night is not today'); assert.equal(h(20), at(28, 8));
});
test('opening the app: an update that was cut off is finished from the prices already on the phone', async () => {
  const db = await fresh(); const log: string[] = []; const c = client({ 'swsh3-136': furret }, log); const [a] = await B.addCopies(db, [await copy('swsh3-136', 'normal')]); const w = await copy('swsh3-136', 'reverse');
  await B.addWish(db, { cardId: 'swsh3-136', lang: 'en', variantKey: 'reverse', variantLabel: 'Reverse', target: 0.5, currency: 'USD', name: 'Furret', setName: 'x', num: '136', official: 189, setId: 'swsh3', serieId: 'swsh', price: null, priceCurrency: null } as any); void w;
  await refreshAll(db, cat, c, 'tcgplayer', undefined, false); assert.equal(await B.getSetting(db, 'updating'), '');
  await db.runAsync("UPDATE items SET price=5, priceCheckedAt='2026-01-01T00:00:00.000Z'"); await db.runAsync('UPDATE wishlist SET price=5'); await B.setSetting(db, 'updating', '1'); log.length = 0;
  const r = await refreshAll(db, cat, c, 'tcgplayer', undefined, false); assert.equal(log.length, 0); assert.equal((await B.getItem(db, a))!.price, 0.1); assert.equal((await B.listWishes(db))[0].price, 0.4); assert.equal(r.fetched, 0);
  await db.runAsync("UPDATE items SET price=5, priceCheckedAt='2026-01-01T00:00:00.000Z'"); assert.equal((await refreshAll(db, cat, c, 'tcgplayer', undefined, false)).hits.length, 1, 'newer prices seen on the card page reach the binder too');
  assert.equal((await B.getItem(db, a))!.price, 0.1); assert.equal((await refreshAll(db, cat, c, 'tcgplayer', undefined, false)).hits.length, 0, 'then there is nothing left to do');
});
test('graph: only prices for the same condition or grade become dots', () => {
  const c = (o: object) => ({ id: 1, condition: 'NM', grader: '', grade: '', checkedAt: '2026-12-01T10:00:00Z', ...o }) as any; const list = [c({ id: 1, checkedAt: '2026-12-20T10:00:00Z' }), c({ id: 2 }), c({ id: 3, condition: 'LP' }), c({ id: 4, grader: 'PSA', grade: '9' }), c({ id: 5, grader: 'PSA', grade: '10' })];
  const ids = (o: object) => G.matching(list, { condition: 'NM', grader: '', grade: '', ...o } as any).map((x) => x.id);
  assert.deepEqual([ids({}), ids({ condition: 'LP' }), ids({ grader: 'PSA', grade: '10' }), ids({ condition: 'HP' })], [[2, 1], [3], [5], []]);
});
test('graph: ranges appear as the history grows', () => {
  const r = (first: string) => G.rangesFor([first, '2026-12-27', '2026-12-28']); assert.deepEqual(r('2026-12-01'), []); assert.deepEqual(r('2026-10-01'), ['1M', 'All']); assert.deepEqual(r('2025-01-01'), ['1M', '3M', '6M', '1Y', 'All']);
  assert.deepEqual(G.rangesFor(['2026-11-19', '2026-12-24']), [], 'one price is nothing to compare'); assert.deepEqual(G.rangesFor(['2026-01-01', '2026-11-01', '2026-12-24']), ['3M', '6M', 'All']);
  assert.equal(G.startOf('1M', '2026-01-01', '2026-12-28'), '2026-11-28'); assert.equal(G.startOf('All', '2026-01-01', '2026-12-28'), '2026-01-01'); assert.equal(G.startOf('1Y', '2026-11-01', '2026-12-28'), '2026-11-01');
});
test('graph: what was paid is averaged in one currency, and a far-off cost does not flatten the line', () => {
  const lot = (qty: number, unitCost: number | null, currency: string | null) => ({ qty, unitCost, currency });
  assert.deepEqual(G.averagePaid([lot(1, 4, 'USD'), lot(3, 8, 'USD'), lot(1, 100, 'EUR'), lot(2, null, null)], 'USD'), { v: 7, same: false }); assert.equal(G.averagePaid([lot(1, 4, 'EUR')], 'USD'), null);
  const p = [{ day: '2026-12-01', v: 5 }, { day: '2026-12-03', v: 5.2 }, { day: '2026-12-11', v: 5.6 }];
  const near = G.draw(p, [{ day: '2026-12-05', v: 5.1 }], 4.5, 200, 100); assert.equal(near.paidOff, null); assert.ok(near.paidY! > near.line[0].y); assert.ok(Math.abs((near.line[1].x - 9) / 182 - 0.2) < 1e-9, 'days are spaced by date');
  for (const v of [...near.line, ...near.dots]) assert.ok(v.x >= 9 && v.x <= 191 && v.y >= 9 && v.y <= 91);
  assert.deepEqual([G.draw(p, [], 60, 200, 100).paidOff, G.draw(p, [], 0.5, 200, 100).paidOff], ['above', 'below']);
  const flat = G.draw([{ day: '2026-12-01', v: 100 }, { day: '2026-12-02', v: 100.01 }], [], null, 200, 100); assert.ok(Math.abs(flat.line[0].y - flat.line[1].y) < 1, 'a cent on a $100 card is not a cliff');
  assert.equal(G.nearest(near.line, 40), 1); assert.deepEqual([G.percent(5, 5.5), G.percent(100, 100.01)], ['10%', 'under 1%']);
});

test('swiping: one card at a time, a short drag springs back, and the ends hold', () => {
  const l = (i: number, dx: number, vx = 0) => landing(i, 5, dx, vx, 400);
  assert.deepEqual([l(2, -150), l(2, 150), l(2, -70), l(2, -40, -900), l(2, 40, 900)], [3, 1, 2, 3, 1]); assert.equal(l(2, -390, -9000), 3);
  assert.equal(l(2, -90), 3, 'a slow drag needs a fifth of the screen'); assert.equal(l(2, -200, 900), 2, 'flicked back'); assert.deepEqual([l(4, -300, -900), l(0, 300, 900)], [4, 0]);
});
test('swiping: the order holds when cards are removed or combined', () => {
  const r = (i: number, gone: number[], became?: number) => reorder([10, 20, 30, 40], i, new Set([10, 20, 30, 40].filter((x) => !gone.includes(x))), became);
  assert.deepEqual(r(2, [10]), { ids: [20, 30, 40], index: 1 }); assert.equal(r(2, [30]), null, 'the open card is gone');
  assert.deepEqual(r(2, [], 10), { ids: [20, 10, 40], index: 1 }, 'combined with an earlier card, still in the same place'); assert.deepEqual(r(0, [], 40), { ids: [40, 20, 30], index: 0 });
});
test('swiping: the binder scrolls back only when the card is off screen', () => {
  const s = { head: 200, row: 100 }; assert.equal(scrollFor(1, s, { y: 0, height: 600 }), null); assert.equal(scrollFor(20, s, { y: 0, height: 600 }), 1950); assert.equal(scrollFor(0, s, { y: 900, height: 600 }), 0);
});

test('scan list: singles count a card once, bulk counts every copy', () => {
  let n = 1; type E = { id: number; card: { id: string; lang: string }; qty: number }; let l: E[] = [];
  const scan = (id: string, mode: 'singles' | 'bulk', lang = 'en') => { const r = addScan<E>(l, { id, lang }, mode, () => ({ id: n++, card: { id, lang }, qty: 1 })); l = r.list; return r; };
  assert.equal(scan('a', 'singles').did, 'new'); assert.equal(scan('b', 'singles').did, 'new');
  const before = l; assert.equal(scan('a', 'singles').did, 'repeat'); assert.equal(l, before);
  assert.equal(scan('a', 'singles', 'ja').did, 'new', 'the Japanese card is another card'); l = takeBack(l, 3); assert.equal(l.length, 2);
  const more = scan('a', 'bulk'); assert.equal(more.did, 'more'); assert.equal(more.entry.qty, 2); assert.equal(l.length, 2);
  l = takeBack(l, more.entry.id); assert.deepEqual(l.map((e) => [e.card.id, e.qty]), [['b', 1], ['a', 1]]);
  l = addVersion(l, more.entry.id, (e) => ({ ...e, id: n++, qty: 1 })); assert.deepEqual(l.map((e) => e.card.id), ['b', 'a', 'a']);
  assert.equal(scan('a', 'bulk').entry.id, more.entry.id, 'a new copy goes to the scanned entry, not the version added by hand');
  assert.equal(scan('a', 'singles').did, 'repeat'); l = takeBack(takeBack(l, more.entry.id), more.entry.id); assert.deepEqual(l.map((e) => e.qty), [1, 1]);
  assert.equal(l.some((e) => e.id === more.entry.id), false, 'the last copy takes its entry with it');
});
test('scanning: bulk needs a longer gap before the same card counts again', () => {
  const run = (gone: number, gap: number) => { const d = new Decider(); d.gone = gone; let t = 0, adds = 0; const see = (h: any[], ms: number) => { for (const end = t + ms; t < end;) if (d.picture(h, (t += 100)).do === 'add') adds++; }; const card = [{ id: 'a', d: 0.05 }, { id: 'z', d: 0.4 }]; see(card, 1000); see([], gap); see(card, 1000); return adds; };
  assert.equal(run(500, 800), 2); assert.equal(run(1000, 800), 1); assert.equal(run(1000, 1300), 2); assert.equal(run(1000, 0), 1);
});

test('set symbols: every one is cut to its own shape, and unknown sets get none', async () => {
  for (const k of Object.keys(symbols)) { const [serie, id] = k.split('/'); const m = setSymbol(serie, id)!; assert.ok(m.view.width <= m.box.width - 6 && m.view.height <= 17.01 && m.view.width > 5 && m.view.height > 5, k); assert.ok(m.pic.left <= 0 && m.pic.top <= 0 && m.pic.width + m.pic.left >= m.view.width - 0.01 && m.pic.height + m.pic.top >= m.view.height - 0.01, k); }
  assert.match(setSymbol('sm', 'sm1')!.uri, /univ\/sm\/sm1\/symbol\.webp$/); assert.equal(setSymbol('sv', 'sv08'), null); assert.equal(setSymbol(null, 'x'), null);
  const db = await catalog(); for (const k of Object.keys(symbols)) { const [serie, id] = k.split('/'); assert.ok(await db.getFirstAsync('SELECT 1 x FROM sets WHERE id=? AND serieId=?', [id, serie]), k); }
  assert.equal(artist('"Big Mama" Tagawa"Big Mama" Tagawa'), '"Big Mama" Tagawa'); assert.equal(artist('Akira Komayama'), 'Akira Komayama'); assert.equal(artist(null), null); assert.equal(artist(' '), null);
});

const jv = (condition: string, printing: string, price: number | null, more: any = {}) => ({ condition, printing, price, language: 'English', lastUpdated: 1798500000, priceStatus: price === null ? 'unpriced' : 'current', lastKnownPrice: null, ...more });
const jb = (tcgplayerId: string, variants: any[]) => ({ data: [{ tcgplayerId, variants }], _metadata: { apiDailyRequestsRemaining: 94, apiRequestsRemaining: 880 } });
test('justtcg: gives the price of one exact printing and condition, or none', () => {
  const card: any = { lang: 'en', tp: 10, variants: [{ key: 'normal', label: 'Normal', t: 'normal', tp: 10 }, { key: 'reverse', label: 'Reverse Holo', t: 'reverse', tp: 10 }] };
  const body = jb('10', [jv('Near Mint', 'Normal', 5), jv('Lightly Played', 'Normal', 4), jv('Near Mint', 'Reverse Holofoil', 9), jv('Damaged', 'Normal', null, { priceStatus: 'expired', lastKnownPrice: 1.5 }), jv('Near Mint', 'Normal', 99, { language: 'French' })]);
  assert.deepEqual(J.pick(body, card, 'normal', 'NM'), { ok: true, amount: 5, updated: new Date(1798500000000).toISOString(), left: { day: 94, month: 880 } });
  assert.equal((J.pick(body, card, 'normal', 'LP') as any).amount, 4); assert.equal((J.pick(body, card, 'reverse', 'NM') as any).amount, 9);
  assert.deepEqual([J.pick(body, card, 'reverse', 'LP')].map((x: any) => [x.ok, x.why]), [[false, 'none']]);
  assert.deepEqual([J.pick(body, card, 'normal', 'DMG')].map((x: any) => [x.ok, x.why, x.last]), [[false, 'old', 1.5]]);
  assert.equal((J.pick(body, card, 'holo', 'NM') as any).why, 'none'); assert.equal((J.pick({ data: [] }, card, 'normal', 'NM') as any).why, 'none'); assert.equal((J.pick(jb('11', body.data[0].variants), card, 'normal', 'NM') as any).why, 'none');
});
test('justtcg: never guesses between printings that share a name', () => {
  const old: any = { lang: 'en', tp: 20, variants: [{ key: 'holo', label: 'Holo', t: 'holo', tp: 20 }, { key: 'holo|||1st-edition', label: '1st Edition Holo', t: 'holo', st: ['1st-edition'], tp: 20 }] };
  const b = jb('20', [jv('Near Mint', 'Unlimited Holofoil', 300), jv('Near Mint', '1st Edition Holofoil', 9000)]);
  assert.equal((J.pick(b, old, 'holo', 'NM') as any).amount, 300); assert.equal((J.pick(b, old, 'holo|||1st-edition', 'NM') as any).amount, 9000);
  assert.equal((J.pick(jb('20', [jv('Near Mint', 'Holofoil', 1), jv('Near Mint', 'Unlimited Holofoil', 2)]), old, 'holo', 'NM') as any).why, 'unclear');
  const shared: any = { lang: 'en', tp: 30, variants: [{ key: 'reverse', label: 'Reverse', t: 'reverse', tp: 30 }, { key: 'reverse||||pokeball', label: 'Poké Ball', t: 'reverse', f: 'pokeball', tp: 30 }] };
  assert.equal((J.pick(jb('30', [jv('Near Mint', 'Reverse Holofoil', 3)]), shared, 'reverse||||pokeball', 'NM') as any).why, 'unclear');
  assert.equal((J.pick(jb('30', [jv('Near Mint', 'Reverse Holofoil', 3)]), { ...shared, variants: [shared.variants[0], { ...shared.variants[1], tp: 31 }] }, 'reverse||||pokeball', 'NM') as any).ok, false);
  assert.equal((J.pick(jb('31', [jv('Near Mint', 'Holofoil', 7)]), { ...shared, variants: [shared.variants[0], { ...shared.variants[1], tp: 31 }] }, 'reverse||||pokeball', 'NM') as any).amount, 7);
  assert.equal((J.pick(jb('40', [jv('Near Mint', 'Holofoil', 8, { language: 'Japanese' })]), { lang: 'ja', tp: 40, variants: [{ key: 'holo', label: 'Holo', t: 'holo', tp: 40 }] } as any, 'holo', 'NM') as any).amount, 8);
});
test('justtcg: sends the key only to JustTCG, and explains what went wrong', async () => {
  let seen: any; const answer = (status: number, body: any) => (async (u: any, o: any) => { seen = [String(u), o.headers['x-api-key']]; return { ok: status < 400, status, json: async () => body }; }) as any;
  const card: any = { lang: 'en', tp: 10, variants: [{ key: 'normal', label: 'Normal', t: 'normal', tp: 10 }] };
  assert.equal((await J.conditionPrice('tcg_abcdefghij', card, 'normal', 'LP', answer(200, jb('10', [jv('Lightly Played', 'Normal', 4)])))).ok, true);
  assert.match(seen[0], /^https:\/\/api\.justtcg\.com\/v1\/cards\?tcgplayerId=10&condition=Lightly%20Played/); assert.equal(seen[1], 'tcg_abcdefghij');
  assert.equal((await J.conditionPrice('k', { ...card, tp: null, variants: [] }, 'normal', 'NM', (async () => { throw new Error('should not be asked'); }) as any)).ok, false);
  for (const [status, kind] of [[401, 'key'], [403, 'key'], [429, 'limit'], [500, 'other']] as const) await assert.rejects(J.testKey('tcg_abcdefghij', answer(status, { error: 'x' })), (e: any) => e.kind === kind && !e.message.includes('tcg_'));
  await assert.rejects(J.testKey('tcg_abcdefghij', (async () => { throw new TypeError('offline'); }) as any), (e: any) => e.kind === 'offline');
  assert.equal(J.cleanKey(' tcg_abc\n defghij '), 'tcg_abcdefghij'); assert.equal(J.cleanKey('short'), null); assert.equal(J.cleanKey('tcg_ключключключ'), null);
});
test('justtcg: only the latest price is kept, and it stays out of backups and exports', async () => {
  const db = await fresh(); const cat = await catalog(); const card = (await C.getCard(cat, 'en', 'sm1-18'))!;
  const [id] = await B.addCopies(db, [{ card, variantKey: 'normal', variantLabel: 'Normal', condition: 'LP', qty: 1, unitCost: 2, costCurrency: 'USD' }]);
  const k = { cardId: 'sm1-18', lang: 'en' as const, variantKey: 'normal', condition: 'LP' as const, grader: '', grade: '' };
  await B.saveCheck(db, k, { source: 'ebay', amount: 3, currency: 'USD', use: true }, '2026-12-01T00:00:00Z');
  for (const [n, day] of [[4, '02'], [5, '03']] as const) await B.saveCheck(db, k, { source: 'justtcg', amount: n, currency: 'USD', use: true }, `2026-12-${day}T00:00:00Z`);
  assert.deepEqual((await B.listChecks(db, 'sm1-18', 'en', 'normal')).map((c) => [c.source, c.amount]), [['justtcg', 5], ['ebay', 3]]);
  assert.deepEqual([(await B.getItem(db, id))!].map((i) => [i.price, i.priceSource]), [[5, 'checked-justtcg']]);
  const text = await buildBackup(db); assert.ok(!text.includes('justtcg')); const b = readBackup(text); assert.equal(b.items[0].price, null); assert.equal(b.items.length, 1); assert.equal(b.checks.length, 1);
  assert.ok(!(await buildCsv(db)).includes('justtcg')); const other = await fresh(); await restoreBackup(other, b); assert.equal((await B.listLots(other))[0].unitCost, 2);
});

test('bottom row: every button fits, choices fan out, and the picked one stays by the edge', () => {
  const slots = (value: number) => [{ id: 'filter', w: 110, grow: true, options: [20, 60, 56, 49, 62], value }, { id: 'search', w: 48, icon: true, field: true }, { id: 'sort', w: 48, icon: true, options: [54, 40, 42, 24], value: 0 }, { id: 'grid', w: 48, icon: true }];
  const inOrder = (b: { x: number; w: number }[], room: number) => { const s = [...b].sort((a, c) => a.x - c.x); s.forEach((o, i) => { if (i) assert.ok(o.x >= s[i - 1].x + s[i - 1].w + 4.99, `overlap ${i}`); }); assert.ok(s.at(-1)!.x + s.at(-1)!.w <= room + 0.01); };
  for (const room of [328, 359, 379, 420]) {
    const shut = spread(slots(0), room, null); inOrder(Object.values(shut.slots), room); assert.equal(shut.width, room); assert.ok(Object.values(shut.slots).every((s) => s.seen));
    assert.deepEqual(shut.options.filter[0], shut.slots.filter); assert.ok(shut.options.filter.slice(1).every((o) => !o.seen));
    const sort = spread(slots(0), room, 'sort'); assert.deepEqual(sort.slots.sort, { x: 0, w: 48, seen: true }); inOrder([sort.slots.sort, ...sort.options.sort], room); assert.ok(!sort.slots.search.seen && !sort.options.filter[0].seen);
    const find = spread(slots(0), room, 'search'); assert.deepEqual(find.field.search, { x: 56, w: room - 56, seen: true });
    const filter = spread(slots(2), room, 'filter'); assert.equal(filter.options.filter[2].x, 0); inOrder(filter.options.filter, filter.width); assert.ok(filter.options.filter.every((o) => o.seen));
  }
  assert.equal(spread(slots(0), 379, 'filter').width, 379); assert.ok(spread(slots(0).map((s) => ({ ...s, options: s.options?.map((n) => n * 1.3) })), 340, 'filter').width > 340);
});
test('bottom row: tucks away scrolling down, comes back scrolling up, and never on a short page', () => {
  const run = (ys: number[], max = 3000) => ys.reduce((s, y) => tuck(s, y, max), { turn: 0, hidden: false }).hidden;
  assert.equal(run([10, 20, 30]), false); assert.equal(run([20, 60, 120]), true); assert.equal(run([200, 400, 395, 390]), true); assert.equal(run([200, 400, 370]), false); assert.equal(run([200, 400, 370, 380, 390]), false); assert.equal(run([200, 400, 370, 420]), true);
  assert.equal(run([200, 400, 20]), false); assert.equal(run([40, 80, 110], 110), false); assert.equal(run([2900, 3000, 3040, 3000]), true); assert.equal(run([200, -30]), false);
});

const seenCard = (id: string, at: number, more: any = {}) => ({ id, lang: 'en' as const, name: id, setName: 'S', num: '1', official: 1, setId: 's', serieId: null, at, variantKey: null, variantLabel: null, condition: null, ask: '', body: null, price: null, general: false, ...more });
test('looked at: kept for a day, newest first, and a second look keeps the prices', () => {
  const T = 1_800_000_000_000, H = 3_600_000; let l = K.lookAt([], seenCard('a', T), T); l = K.lookAt(l, seenCard('b', T + H), T + H); assert.deepEqual(l.map((x) => x.id), ['b', 'a']);
  l = K.change(l, { id: 'a', lang: 'en' }, { body: { data: [] }, ask: '4.00', condition: 'LP' }); l = K.lookAt(l, seenCard('a', T + 2 * H), T + 2 * H);
  assert.deepEqual(l.map((x) => [x.id, x.at - T, x.ask]), [['a', 0, '4.00'], ['b', H, '']]); // still counted from the lookup
  l = K.lookAt(l, seenCard('b', T + 3 * H), T + 3 * H); assert.equal(l[0].at, T + 3 * H); // had no prices yet, so it starts over
  assert.deepEqual(K.fresh(l, T + 24 * H - 1).map((x) => x.id), ['b', 'a']); assert.deepEqual(K.fresh(l, T + 24 * H).map((x) => x.id), ['b']); assert.equal(K.fresh([seenCard('z', T + 5 * H)], T).length, 0);
  assert.equal(K.hoursLeft(seenCard('a', T), T), 24); assert.equal(K.hoursLeft(seenCard('a', T), T + 23.5 * H), 1);
  assert.deepEqual(K.parseLooked('not json'), []); assert.deepEqual(K.parseLooked('{"a":1}'), []); assert.equal(K.parseLooked(JSON.stringify([...l, null, { id: 5 }])).length, 2);
});
test('looked at: compares an asking price, never across currencies', () => {
  assert.deepEqual(K.compare(4, { amount: 4.7, currency: 'USD' }), { pct: 85, gap: -0.7 }); assert.deepEqual(K.compare(130, { amount: 118.4, currency: 'USD' }), { pct: 110, gap: 11.6 });
  assert.equal(K.compare(4, { amount: 4.7, currency: 'EUR' }), null); assert.equal(K.compare(null, { amount: 1, currency: 'USD' }), null); assert.equal(K.compare(undefined, { amount: 1, currency: 'USD' }), null); assert.equal(K.compare(4, null), null);
});
test('justtcg: one request brings every condition and printing', async () => {
  const calls: any[] = []; const f = (body: any) => (async (u: any, o: any) => { calls.push([String(u), o.method ?? 'GET', o.body ? JSON.parse(o.body) : null]); return { ok: true, status: 200, json: async () => body }; }) as any;
  const card: any = { lang: 'en', tp: 10, variants: [{ key: 'normal', label: 'Normal', t: 'normal', tp: 10 }, { key: 'reverse', label: 'Reverse', t: 'reverse' }] }; assert.deepEqual(J.productsOf(card), [10]);
  const a = await J.allPrices('tcg_abcdefghij', [10], f(jb('10', [jv('Near Mint', 'Normal', 5, { priceHistory: [1, 2, 3] }), jv('Damaged', 'Normal', 1), jv('Near Mint', 'Reverse Holofoil', 9)])));
  assert.deepEqual([J.pick(a.body, card, 'normal', 'NM'), J.pick(a.body, card, 'normal', 'DMG'), J.pick(a.body, card, 'reverse', 'NM')].map((x: any) => x.amount), [5, 1, 9]); assert.deepEqual(a.left, { day: 94, month: 880 }); assert.ok(!JSON.stringify(a.body).includes('priceHistory'));
  const two: any = { lang: 'en', tp: 30, variants: [{ key: 'reverse', label: 'Reverse', t: 'reverse', tp: 30 }, { key: 'reverse||||pokeball', label: 'Poké Ball', t: 'reverse', f: 'pokeball', tp: 31 }] }; assert.deepEqual(J.productsOf(two), [30, 31]);
  const b = await J.allPrices('tcg_abcdefghij', [30, 31], f({ data: [{ tcgplayerId: '31', variants: [jv('Near Mint', 'Holofoil', 7)] }, { tcgplayerId: '30', variants: [jv('Near Mint', 'Reverse Holofoil', 3)] }] }));
  assert.deepEqual(['reverse', 'reverse||||pokeball'].map((k) => (J.pick(b.body, two, k, 'NM') as any).amount), [3, 7]);
  assert.equal(calls.length, 2); assert.match(calls[0][0], /cards\?tcgplayerId=10&/); assert.ok(!calls[0][0].includes('condition')); assert.deepEqual([calls[1][1], calls[1][2].map((i: any) => i.tcgplayerId)], ['POST', ['30', '31']]);
  assert.deepEqual(J.productsOf({ variants: [], tp: null } as any), []); assert.equal((J.pick(null, card, 'normal', 'NM') as any).ok, false);
});
const cc = (o: any): any => ({ lang: 'en', setId: 'ex11', setName: 'Delta Species', official: 113, num: '1', name: 'Beedrill δ', nameEn: null, tp: null, variants: [{ key: 'normal', label: 'Normal', t: 'normal' }, { key: 'normal|||set-logo', label: 'Set Logo Normal', t: 'normal', st: ['set-logo'] }, { key: 'normal|||tom-roos', label: 'Tom Roos', t: 'normal', st: ['tom-roos'] }], ...o });
const entry = (name: string, number: string | null, set_name: string, tcgplayerId = '83775', variants: any[] = []) => ({ name, number, set_name, tcgplayerId, variants });
test('justtcg search: only a card with the same name, number and set counts, and only when it is the only one', () => {
  const bee = cc({}); const yes = (c: any, ...l: any[]) => oneMatch(c, l)?.tcgplayerId ?? null;
  for (const [n, no, set] of [['Beedrill (Delta Species)', '1/113', 'Delta Species'], ['Beedrill (Delta Species) - 001/113', '001/113', 'EX Delta Species'], ['Beedrill (Delta Species)', '1', 'delta species']]) assert.equal(yes(bee, entry(n, no, set)), '83775', `${n} ${no} ${set}`);
  for (const [n, no, set] of [['Kakuna (Delta Species)', '1/113', 'Delta Species'], ['Beedrill (Delta Species)', '2/113', 'Delta Species'], ['Beedrill (Delta Species)', '1/110', 'Delta Species'], ['Beedrill', '1/113', 'Holon Phantoms'], ['Dark Beedrill', '1/113', 'Delta Species'], ['Beedrill ex', '1/113', 'Delta Species'], ['Beedrill (Prerelease)', '1/113', 'Delta Species'], ['Beedrill', null, 'Delta Species']] as any[]) assert.equal(yes(bee, entry(n, no, set)), null, `${n} ${no} ${set}`);
  assert.equal(yes(bee, entry('Beedrill (Delta Species)', '1/113', 'Delta Species', '1'), entry('Beedrill (Delta Species)', '1/113', 'Delta Species', '2')), null); assert.equal(yes(bee), null); assert.equal(oneMatch(bee, [null, {}]), null);
  assert.deepEqual([searchName(bee), setSlug(bee)], ['Beedrill', 'ex-delta-species-pokemon']);
  const en = (o: any, h: any[]) => yes(cc(o), entry(h[0], h[1], h[2]));
  assert.ok(en({ setId: 'sm9', setName: 'Team Up', official: 181, num: '10', name: 'Shaymin ◇' }, ['Shaymin Prism Star', '10/181', 'SM - Team Up'])); assert.ok(en({ setId: 'sma', setName: 'Hidden Fates Shiny Vault', official: 94, num: 'SV72', name: 'Scizor-GX' }, ['Scizor GX', 'SV72/SV94', 'Hidden Fates: Shiny Vault']));
  assert.ok(en({ setId: 'xyp', setName: 'XY Black Star Promos', official: 211, num: 'XY01', name: 'Chespin' }, ['Chespin', 'XY01', 'XY Promos'])); assert.ok(en({ setId: 'g1', setName: 'Generations', official: 83, num: 'RC29', name: 'Pikachu' }, ['Pikachu', 'RC29/RC32', 'Generations: Radiant Collection'])); assert.ok(en({ setId: 'sm9', setName: 'Team Up', official: 181, num: '172', name: 'Brock’s Grit' }, ["Brock's Grit", '172/181', 'SM - Team Up']));
  const ja = { lang: 'ja', setId: 'PCG7', setName: 'ホロンの幻影', official: 52, num: '024', name: 'ギャラドス（デルタ種）', nameEn: 'Gyarados' };
  assert.ok(en(ja, ['Gyarados (Delta Species)', '024/052', 'Holon Phantom'])); assert.ok(!en(ja, ['Gyarados (Delta Species)', '024/110', 'Holon Phantoms'])); assert.deepEqual([searchName(cc(ja)), setSlug(cc(ja))], ['Gyarados', 'holon-phantom-pokemon-japan']); assert.equal(searchName(cc({ ...ja, nameEn: null })), null);
  const new151 = { lang: 'ja', setId: 'SV2a', setName: 'ポケモンカード151', official: 165, num: '025', name: 'ピカチュウ', nameEn: 'Pikachu' }; assert.ok(en(new151, ['Pikachu - 025/165', '025/165', 'SV2a: Pokemon Card 151'])); assert.ok(!en(new151, ['Pikachu - 025/165 (Master Ball Pattern)', '025/165', 'SV2a: Pokemon Card 151']));
});
test('justtcg search: one lookup when the set is found, two at most, and never a guess', async () => {
  const calls: string[] = []; const f = (...bodies: any[]) => (async (u: any) => { calls.push(String(u)); const b = bodies.shift(); if (b === undefined) throw new Error('too many'); return { ok: b !== 400, status: b === 400 ? 400 : 200, json: async () => (b === 400 ? {} : { ...b, _metadata: { apiDailyRequestsRemaining: 90, apiRequestsRemaining: 800 } }) }; }) as any;
  const v = [jv('Near Mint', 'Normal', 12), jv('Near Mint', 'Reverse Holofoil', 40)], right = entry('Beedrill (Delta Species)', '1/113', 'Delta Species', '83775', v), other = entry('Beedrill', '17/102', 'Base Set', '5', v), bee = cc({});
  const a = await J.searchPrices('k', bee, f({ data: [other, right] })); assert.equal(calls.length, 1); assert.match(calls[0], /cards\?q=Beedrill&game=pokemon&set=ex-delta-species-pokemon&limit=20/); assert.equal(a.body.found, '83775'); assert.deepEqual(a.left, { day: 90, month: 800 });
  assert.deepEqual(['normal', 'normal|||set-logo', 'normal|||tom-roos'].map((k) => (J.pick(a.body, bee, k, 'NM') as any).amount), [12, 40, undefined]);
  for (const first of [{ data: [] }, 400]) { calls.length = 0; const b = await J.searchPrices('k', bee, f(first, { data: [other, right] })); assert.equal(calls.length, 2); assert.ok(!calls[1].includes('set=')); assert.equal(b.body.found, '83775'); }
  calls.length = 0; const c = await J.searchPrices('k', bee, f({ data: [other] })); assert.equal(calls.length, 1); assert.equal(c.body.found, null); assert.equal((J.pick(c.body, bee, 'normal', 'NM') as any).why, 'none');
  calls.length = 0; assert.equal((await J.conditionPrice('k', bee, 'normal|||set-logo', 'NM', f({ data: [right] })) as any).amount, 40); assert.equal((await J.conditionPrice('k', bee, 'normal|||tom-roos', 'NM', f()) as any).why, 'none'); assert.equal(calls.length, 1);
  // A saved answer from before must not lend its listing to a card whose own is known
  assert.equal((J.pick(a.body, cc({ tp: 9 }), 'normal', 'NM') as any).ok, false);
});
test('justtcg: the logo-stamped reverse holo of the ex sets gets the reverse holo price', async () => {
  const b = (tp: string) => jb(tp, [jv('Near Mint', 'Normal', 2), jv('Near Mint', 'Reverse Holofoil', 15)]); const amount = (c: any, k: string) => (J.pick(b('7'), c, k, 'NM') as any).amount ?? null; const V = (t: string, st?: string[], tp?: number) => ({ key: st ? `${t}|||${st}` : t, label: t, t, st, tp });
  const shape1 = cc({ setId: 'ex7', variants: [V('normal', undefined, 7), V('reverse', ['set-logo'], 7)] }), shape2 = cc({ setId: 'ex16', tp: 7, variants: [V('normal'), V('normal', ['set-logo'])] }), shape3 = cc({ setId: 'ex15', variants: [V('normal', undefined, 7), V('normal', ['set-logo']), V('reverse', undefined, 7), V('normal', ['jun-hasebe'])] });
  assert.deepEqual(['normal', 'reverse|||set-logo'].map((k) => amount(shape1, k)), [2, 15]); assert.deepEqual(['normal', 'normal|||set-logo'].map((k) => amount(shape2, k)), [2, 15]); assert.deepEqual(['normal', 'reverse', 'normal|||set-logo', 'normal|||jun-hasebe'].map((k) => amount(shape3, k)), [2, 15, 15, null]);
  // The same stamp on a newer card is a promo of its own
  const promo = cc({ setId: 'sv08.5', tp: 7, variants: [V('normal'), V('holo', ['set-logo'])] }); assert.equal(amount(promo, 'holo|||set-logo'), null);
  // Every such printing in the real catalog can now be asked about, as long as the card has a listing
  const db = await catalog(); const rows = await db.getAllAsync<any>("SELECT setId, tp, vs FROM cards WHERE lang='en' AND setId IN ('ex7','ex8','ex9','ex10','ex11','ex12','ex13','ex14','ex15','ex16') AND vs LIKE '%set-logo%'");
  let priced = 0, unlisted = 0; for (const r of rows) { const c = cc({ setId: r.setId, tp: r.tp, variants: asVariants(JSON.parse(r.vs)) }); for (const x of c.variants.filter((y: any) => String(y.st) === 'set-logo')) { const p = listingOf(c, x.key); if (!p) { unlisted++; continue; } const f: any = J.pick(jb(String(p), [jv('Near Mint', 'Reverse Holofoil', 15)]), c, x.key, 'NM'); if (f.amount === 15) priced++; } }
  assert.ok(priced > 800 && priced + unlisted === 934, `${priced} priced, ${unlisted} without a listing`); console.log(`logo reverses: ${priced} priced, ${unlisted} searched for`);
});
test('listing numbers: fill the gaps once, and never replace one', async () => {
  const db = await catalog(); const tp = async (id: string, lang = 'en') => (await db.getFirstAsync<any>('SELECT tp FROM cards WHERE lang=? AND id=?', [lang, id]))?.tp ?? null; const count = async () => (await db.getFirstAsync<any>("SELECT count(*) n FROM cards WHERE tp IS NOT NULL")).n;
  const before = await count(); const same = await tp('ex16-20'); assert.equal(await tp('ex11-1'), null);
  await db.runAsync('UPDATE cards SET tp=1 WHERE lang=? AND id=?', ['en', 'ex13-24']); const n = await addListings(db); assert.equal(n, Object.keys(listings.en).length + Object.keys(listings.ja).length - 1);
  assert.equal(await tp('ex11-1'), 83775); assert.equal(await tp('ex13-24'), 1); assert.equal(await tp('ex16-20'), same); assert.equal(await count(), before + n + 1); assert.equal(await addListings(db), 0);
  for (const l of [listings.en, listings.ja]) assert.equal(new Set(Object.values(l)).size, Object.values(l).length);
  const bee = (await C.getCard(db, 'en', 'ex11-1'))!; assert.deepEqual(J.productsOf(bee), [83775]); const b = jb('83775', [jv('Near Mint', 'Holofoil', 45), jv('Near Mint', 'Reverse Holofoil', 80)]); assert.deepEqual(['holo', 'holo|||set-logo'].map((k) => (J.pick(b, bee, k, 'NM') as any).amount), [45, 80]);
});
const dayFile = (p: Record<string, any>, at = '2026-12-30T20:05:56Z', fill = 30_000) => JSON.stringify({ v: 1, at, p: { ...Object.fromEntries(Array.from({ length: fill }, (_, i) => [String(9_000_000 + i), { Normal: 100 }])), ...p } });
const dayNet = (files: { date?: string; body?: string }, log: string[] = []) => (async (u: any) => { log.push(String(u).split('/').pop()!); const b = String(u).endsWith('date.txt') ? files.date : files.body; if (b === undefined) throw new TypeError('offline'); return new Response(b, { status: 200 }); }) as any;
const FLAAFFY = { '85487': { Normal: 1219, 'Reverse Holofoil': 3679 } };
test('daily prices: downloaded once a day, all or nothing', async () => {
  const db = await catalog(); await D.openDaily(db); const at = '2026-12-30T20:05:56Z', t0 = Date.parse('2026-12-31T12:00:00Z'), H = 3_600_000; let log: string[] = [];
  assert.equal(await D.dailyFor(db, [85487]), null); await assert.rejects(D.updateDaily(db, dayNet({}), t0));
  assert.equal(await D.updateDaily(db, dayNet({ date: at, body: dayFile(FLAAFFY) }, log), t0), true); assert.deepEqual(log, ['date.txt', 'prices.json']); assert.equal(await D.dailyDate(db), at); assert.deepEqual((await D.dailyFor(db, [85487, null, 5]))!.of.get(85487), FLAAFFY['85487']);
  log = []; assert.equal(await D.updateDaily(db, dayNet({ date: at, body: '' }, log), t0 + H / 2), false); assert.deepEqual(log, []); assert.equal(await D.updateDaily(db, dayNet({ date: at, body: '' }, log), t0 + 2 * H), false); assert.deepEqual(log, ['date.txt']);
  const next = '2026-12-31T20:05:56Z', full = dayFile({ '85487': { Normal: 1300 } }, next);
  for (const body of [full.slice(0, 200_000), dayFile({}, next, 10), '<html>', '{"v":2}', undefined]) { await assert.rejects(D.updateDaily(db, dayNet({ date: next, body }), t0 + 9 * H)); assert.equal((await D.dailyFor(db, [85487]))!.of.get(85487)!.Normal, 1219); assert.equal(await D.dailyDate(db), at); }
  assert.equal(await D.updateDaily(db, dayNet({ date: next, body: dayFile(FLAAFFY) }), t0 + 9 * H), false); assert.equal(await D.updateDaily(db, dayNet({ date: next, body: full }), t0 + 9 * H), true); assert.equal((await D.dailyFor(db, [85487]))!.of.get(85487)!.Normal, 1300);
});
test('daily prices: dollars where TCGdex only has euros, for the right printing', async () => {
  const day = { at: '2026-12-30T20:05:56Z', of: new Map(Object.entries(FLAAFFY).map(([k, v]) => [Number(k), v as any])) }; const vs = [{ t: 'normal', tp: 85487, cm: 277235 }, { t: 'normal', st: ['set-logo'] }, { t: 'reverse', tp: 85487, cm: 277235 }];
  const raw = (tcg: any, ids = true) => ({ id: 'ex15-30', name: 'Flaaffy δ', pricing: { tcgplayer: tcg, cardmarket: eur({ trend: 2.39 }) }, thirdParty: ids ? { tcgplayer: 85487, cardmarket: 277235 } : undefined, variants_detailed: vs.map((v) => ({ type: v.t, stamp: v.st, variantId: 'a', thirdParty: ids ? { tcgplayer: v.tp, cardmarket: v.cm } : undefined, pricing: ids && v.tp ? { tcgplayer: tcg, cardmarket: eur({ trend: 2.39 }) } : undefined })) });
  const best = (live: any, k: string) => { const q = bestQuote(quotesFor(k, live), 'tcgplayer'); return q && [q.amount, q.currency]; };
  assert.deepEqual(best(parseLiveCard(raw(null), vs), 'normal'), [2.39, 'EUR']);
  for (const ids of [true, false]) { const l = parseLiveCard(raw(null, ids), vs, day); assert.deepEqual(['normal', 'reverse', 'normal|||set-logo'].map((k) => best(l, k)), [[12.19, 'USD'], [36.79, 'USD'], [36.79, 'USD']]); assert.equal(l.variants.length, 3); }
  // The newer of the two wins, and gaps are filled either way
  const old = { ...usd({ normal: 9 }), updated: '2026-12-26T20:00:00.000Z' }, newer = { ...usd({ normal: 9 }), updated: '2026-12-31T20:00:00.000Z' };
  assert.deepEqual(best(parseLiveCard(raw(old), vs, day), 'normal'), [12.19, 'USD']); assert.deepEqual(best(parseLiveCard(raw(newer), vs, day), 'normal'), [9, 'USD']); assert.deepEqual(best(parseLiveCard(raw(newer), vs, day), 'reverse'), [36.79, 'USD']);
  // A set where the card itself has the number, and one with a stamp that is not a reverse holo
  const bee = parseLiveCard({ id: 'ex11-1', name: 'x' }, [{ t: 'holo' }, { t: 'holo', st: ['set-logo'] }], { at: day.at, of: new Map([[83775, { Holofoil: 5176, 'Reverse Holofoil': 8196 }]]) }, 83775); assert.deepEqual([bee.variants.length, best(bee, 'holo'), best(bee, 'holo|||set-logo')], [2, [51.76, 'USD'], [81.96, 'USD']]);
  const promo = parseLiveCard({ id: 'sv08.5-1', name: 'x' }, [{ t: 'holo', tp: 7 }, { t: 'holo', st: ['set-logo'] }], { at: day.at, of: new Map([[7, { Holofoil: 100 }]]) }); assert.equal(best(promo, 'holo|||set-logo'), null);
  const ja = parseLiveCard({ id: 'E1-20', name: 'x' }, [{ t: 'normal', st: ['1st edition'] }, { t: 'normal', sub: 'unlimited' }], { at: day.at, of: new Map([[7, { '1st Edition': 300, Unlimited: 100 }]]) }, 7); assert.deepEqual(ja.variants.map((v) => [v.key, best(ja, v.key)]), [['normal|||1st edition', [3, 'USD']], ['normal|unlimited', [1, 'USD']]]);
  const both = parseLiveCard({ id: 'base1-4', name: 'x' }, [{ t: 'reverse', tp: 7 }, { t: 'reverse', f: 'pokeball', tp: 7 }], { at: day.at, of: new Map([[7, { 'Reverse Holofoil': 100 }]]) }); assert.equal(best(both, 'reverse||||pokeball'), null);
});
test('daily prices: reach the binder the same day, leave typed prices alone, and work offline', async () => {
  const cat = await catalog(); await D.openDaily(cat); const user = await fresh(); const log: string[] = []; const euro = { id: 'ex15-30', name: 'Flaaffy δ', thirdParty: { cardmarket: 277235 }, pricing: { cardmarket: eur({ trend: 2.39 }) } };
  const client = new Client(fakeFetch({ 'ex15-30': euro }, log), 0, 4, 1000, 1); const card = (await C.getCard(cat, 'en', 'ex15-30'))!; const line = (condition: any) => ({ card, variantKey: 'normal', variantLabel: 'Normal', condition, qty: 1, unitCost: null, costCurrency: 'USD', quote: null });
  await B.addCopies(user, [line('NM'), line('LP')] as any); const items = await B.listItems(user); const typed = items.find((i) => i.condition === 'LP')!;
  await B.saveCheck(user, { cardId: 'ex15-30', lang: 'en', variantKey: 'normal', condition: 'LP', grader: '', grade: '' }, { source: 'ebay', amount: 7, currency: 'USD', use: true });
  const now = async () => (await B.listItems(user)).map((i) => [i.condition, i.price, i.currency]).sort(); await refreshAll(user, cat, client, 'tcgplayer', undefined, false); assert.deepEqual(await now(), [['LP', 7, 'USD'], ['NM', 2.39, 'EUR']]); const asked = log.length;
  await D.updateDaily(cat, dayNet({ date: '2026-12-30T20:05:56Z', body: dayFile(FLAAFFY) })); await refreshAll(user, cat, client, 'tcgplayer', undefined, false); assert.deepEqual(await now(), [['LP', 7, 'USD'], ['NM', 12.19, 'USD']]); assert.equal(log.length, asked, 'TCGdex is not asked again'); assert.ok(typed);
  assert.deepEqual((await B.priceHistory(user, 'ex15-30', 'en', 'normal', 'tcgplayer')).map((h) => h.amount), [12.19]); await refreshAll(user, cat, client, 'cardmarket', undefined, true); assert.deepEqual((await now())[1], ['NM', 2.39, 'EUR']);
  const down = new Client(fakeFetch({ 'ex15-31': 'down', 'ex15-30': 'down' }), 0, 4, 1000, 1), empty = await fresh(); const off = await getLive(empty, cat, down, 'en', 'ex15-30'); assert.equal(off.state, 'saved'); assert.equal(off.fetchedAt, Date.parse('2026-12-30T20:05:56Z')); assert.equal(quotesFor('normal', off.live!)[0].amount, 12.19); assert.equal((await getLive(empty, cat, down, 'en', 'ex15-31')).state, 'offline');
  const tag = await getTag(empty, cat, down, 'en', 'ex15-30', 'tcgplayer'); assert.equal(tag.state, 'fresh'); assert.equal(cheapest(tag.live!, 'tcgplayer')!.amount, 12.19); assert.equal((await getTag(empty, cat, down, 'en', 'ex15-30', 'cardmarket')).state, 'saved');
});
const noId = (trend = 2.39) => ({ id: 'ex15-30', name: 'Flaaffy δ', thirdParty: { cardmarket: 277235 }, pricing: { tcgplayer: null, cardmarket: eur({ trend }) }, variants_detailed: [{ type: 'normal', variantId: 'a', thirdParty: { cardmarket: 277235 }, pricing: { cardmarket: eur({ trend }) } }, { type: 'normal', stamp: ['set-logo'], variantId: 'b' }, { type: 'reverse', variantId: 'c', thirdParty: { cardmarket: 277235 } }] });
const DAY = '2026-12-30T20:05:56Z'; const wipe = `UPDATE cards SET vs=replace(replace(vs, '"tp":85487,', ''), '"tp":86195,', '') WHERE lang='en' AND id IN ('ex15-30', 'ex15-31')`;
test('listing numbers: an answer without them no longer erases them', async () => {
  const cat = await catalog(), user = await fresh(); await D.openDaily(cat); const c = new Client(fakeFetch({ 'ex15-30': noId() }), 0, 4, 1000, 1); const numbers = async () => (await C.getCard(cat, 'en', 'ex15-30'))!.variants.map((v) => v.tp);
  await getLive(user, cat, c, 'en', 'ex15-30', true); await getLive(user, cat, c, 'en', 'ex15-30', true); assert.deepEqual(await numbers(), [85487, 85487, 85487]); await D.updateDaily(cat, dayNet({ date: DAY, body: dayFile(FLAAFFY) })); assert.equal(bestQuote(quotesFor('normal', (await getLive(user, cat, c, 'en', 'ex15-30', true)).live!), 'tcgplayer')!.amount, 12.19);
  // Printings described in another way than in the list: the card keeps its number
  const other = new Client(fakeFetch({ 'ex15-30': { ...noId(), variants_detailed: [{ type: 'normal', subtype: 'unlimited', variantId: 'a' }] } }), 0, 4, 1000, 1); await getLive(user, cat, other, 'en', 'ex15-30', true); const card = (await C.getCard(cat, 'en', 'ex15-30'))!; assert.equal(listingOf(card, card.variants[0].key), 85487);
});
test('listing numbers: what an older version erased comes back, once, and nothing else changes', async () => {
  const cat = await catalog(), shipped = await catalog(), all = () => cat.getAllAsync<any>('SELECT lang, id, vs, tp, name FROM cards ORDER BY lang, id'); const before = await all(); await C.addSet(cat, 'en', { id: 'new1', name: 'New', cards: [{ id: 'new1-1', localId: '1', name: 'Fresh' }] });
  await cat.runAsync(wipe); await cat.runAsync(`UPDATE cards SET vs='[{"t":"normal","tp":5},{"t":"reverse"}]' WHERE lang='en' AND id='ex15-41'`); await cat.runAsync(`UPDATE cards SET vs='[{"t":"normal","sub":"unlimited"}]' WHERE lang='en' AND id='ex15-55'`);
  assert.equal(await needsRestore(cat), true); const t = Date.now(); assert.equal(await restoreNumbers(cat, shipped), 4); assert.ok(Date.now() - t < 1500); assert.equal(await needsRestore(cat), false);
  const after = new Map((await all()).map((r) => [r.lang + r.id, r])); for (const b of before) if (!['ex15-41', 'ex15-55'].includes(b.id)) assert.deepEqual({ ...after.get(b.lang + b.id), vs: JSON.parse(after.get(b.lang + b.id).vs) }, { ...b, vs: JSON.parse(b.vs) }, b.id);
  assert.deepEqual(JSON.parse(after.get('enex15-41').vs), [{ t: 'normal', tp: 5 }, { t: 'reverse', tp: 89938 }], 'a number that is there stays'); assert.equal(after.get('enex15-55').tp, 87689); assert.ok(after.has('ennew1-1'));
});
test('daily prices: reach a phone that used an older version, also when TCGdex gives no answer', async () => {
  for (const answer of [noId(), 'down']) {
    const cat = await catalog(), user = await fresh(); await cat.runAsync(wipe); await restoreNumbers(cat, await catalog()); await D.openDaily(cat); await D.updateDaily(cat, dayNet({ date: DAY, body: dayFile({ ...FLAAFFY, '86195': { Normal: 214 } }) }));
    for (const id of ['ex15-30', 'ex15-31']) await B.addCopies(user, [{ card: (await C.getCard(cat, 'en', id))!, variantKey: 'normal', variantLabel: 'Normal', condition: 'NM', qty: 1, unitCost: null, costCurrency: 'USD', quote: { source: 'cardmarket', amount: 2.39, currency: 'EUR', low: null, updated: null } }] as any); const typed = (await B.listItems(user)).find((i) => i.cardId === 'ex15-31')!; await B.setManualPrice(user, typed.id, { amount: 5, currency: 'EUR', note: null, url: null });
    const c = new Client(fakeFetch({ 'ex15-30': answer, 'ex15-31': answer }), 0, 4, 1000, 1); await refreshAll(user, cat, c, 'tcgplayer'); const items = Object.fromEntries((await B.listItems(user)).map((i) => [i.cardId, [i.price, i.currency]])); assert.deepEqual(items, { 'ex15-30': [12.19, 'USD'], 'ex15-31': [5, 'EUR'] });
    if (answer === 'down') { await refreshAll(user, cat, c, 'cardmarket'); assert.deepEqual((await B.listItems(user)).find((i) => i.cardId === 'ex15-30')!.price, 12.19); }
  }
});
test('bottom row: a button can sit at the far edge, unless another one fills the row', () => {
  const s = (grow: boolean) => [{ id: 'back', w: 48, icon: true }, { id: 'mid', w: 60, grow }, { id: 'view', w: 48, icon: true, end: true }];
  for (const room of [300, 340, 392]) { const a = spread(s(false), room, null); assert.equal(a.slots.back.x, 0); assert.equal(a.slots.view.x + 48, room); assert.equal(a.width, room); const b = spread(s(true), room, null); assert.equal(b.slots.view.x + 48, room); assert.equal(b.slots.view.x, b.slots.mid.x + b.slots.mid.w + 8); }
  assert.equal(spread(s(false), 120, null).slots.view.x, 124, 'too narrow: it stays after the others');
});
test('search box: a late answer never undoes newer letters, and a cleared search still clears', () => {
  let e = echo(['C', 'Ce', 'Cel'], 'C'); assert.deepEqual(e, { waiting: ['Ce', 'Cel'], outside: false });
  e = echo(e.waiting, 'Cel'); assert.deepEqual(e, { waiting: [], outside: false });
  e = echo(['a', 'ab', 'a'], 'a'); e = echo(e.waiting, 'ab'); assert.equal(e.outside, false, 'a letter typed and taken back'); assert.deepEqual(echo(e.waiting, 'a'), { waiting: [], outside: false });
  assert.equal(echo([], '').outside, true); assert.equal(echo(['x'], 'Pikachu').outside, true);
});
test('wishlist: a target is reached at or under it, and only in the same currency', () => {
  const w = (price: number | null, target: number | null, priceCurrency = 'USD') => reached({ price, target, priceCurrency, currency: 'USD' });
  assert.deepEqual([w(9, 10), w(10, 10), w(10.01, 10), w(null, 10), w(5, null), w(9, 10, 'EUR')], [true, true, false, false, false, false]);
});
test('looked at: stays out of backups', async () => {
  const db = await fresh(); await B.setSetting(db, 'looked', JSON.stringify([seenCard('a', 1)])); await B.setSetting(db, 'offer', '80'); const t = await buildBackup(db); assert.ok(!t.includes('looked')); assert.ok(t.includes('offer'));
});

test('cheapest: lowest printing, in one currency, and says when others can cost more', () => {
  const live = parseLiveCard({ id: 'sm1-18', name: 'Bounsweet', pricing: { tcgplayer: { unit: 'USD', normal: { marketPrice: 0.13 }, reverse: { marketPrice: 0.29 } }, cardmarket: { unit: 'EUR', avg: 0.07, trend: 0.07, 'avg-holo': 0.24, 'trend-holo': 0.24 } }, variants: { normal: true, reverse: true } } as any, [{ key: 'normal', label: 'Normal', t: 'normal' }, { key: 'reverse', label: 'Reverse Holo', t: 'reverse' }] as any);
  assert.deepEqual(cheapest(live, 'tcgplayer'), { amount: 0.13, currency: 'USD', from: true }); assert.equal(cheapest(live, 'cardmarket')!.currency, 'EUR');
  assert.equal(cheapest({ ...live, rootTcg: null, tcg: {} }, 'tcgplayer')!.currency, 'EUR'); assert.equal(cheapest({ ...live, rootTcg: null, tcg: {}, rootMkt: null, mkt: {} }, 'tcgplayer'), null);
});
test('market: loads what is on screen, four at a time, and stops when offline', async () => {
  const asked: string[] = []; let now = 0, most = 0; const gates: (() => void)[] = []; const tick = () => new Promise((r) => setTimeout(r, 5));
  const m = new Market('en', async (_l, id) => { asked.push(id); most = Math.max(most, ++now); await new Promise<void>((r) => gates.push(r)); now--; return { live: null, fetchedAt: 1, state: 'fresh' }; }, 'tcgplayer');
  const ids = (a: number, n: number) => Array.from({ length: n }, (_, i) => `c${a + i}`); m.want(ids(0, 9)); assert.equal(asked.length, 0); // off until asked for
  m.turn(true); m.want(ids(0, 9)); await tick(); assert.deepEqual(asked, ids(0, 4)); m.want(ids(50, 3)); while (gates.length) { gates.shift()!(); await tick(); }
  assert.deepEqual(asked, [...ids(0, 4), ...ids(50, 3)]); assert.equal(most, 4); assert.equal(m.price('c0'), null); assert.equal(m.price('c4'), undefined); m.want(ids(50, 3)); await tick(); assert.equal(asked.length, 7);
  let tries = 0; const off = new Market('en', async () => { tries++; return { live: null, fetchedAt: null, state: 'offline' }; }, 'tcgplayer'); off.turn(true); off.want(ids(0, 30)); await tick(); assert.ok(tries >= 4 && tries <= 8, `${tries}`); assert.equal(off.lost, true); assert.equal(off.price('c0'), undefined);
});
test('looked at: browsing keeps prices without putting the card on the list', () => {
  const T = 1_800_000_000_000; let l = K.lookAt([], seenCard('a', T, { quiet: true }), T); assert.equal(l[0].quiet, true); l = K.change(l, { id: 'a', lang: 'en' }, { body: { data: [] } });
  l = K.lookAt(l, seenCard('a', T + 1000), T + 1000); assert.deepEqual([l.length, l[0].quiet, l[0].at, !!l[0].body], [1, false, T, true]); // a scan puts it on the list, with its prices
  l = K.lookAt(K.lookAt(l, seenCard('b', T + 2000), T + 2000), seenCard('a', T + 3000, { quiet: true }), T + 3000); assert.deepEqual(l.map((x) => [x.id, !!x.quiet]), [['b', false], ['a', false]]);
});
test('bottom row: a set\'s five buttons fit a narrow phone', () => {
  const s = [{ id: 'back', w: 48, icon: true }, { id: 'all', w: 48, grow: true, soft: true }, { id: 'missing', w: 85, grow: true, soft: true }, { id: 'owned', w: 78, grow: true, soft: true }, { id: 'prices', w: 48, icon: true }];
  for (const room of [312, 328, 379]) { const r = spread(s, room, null); assert.ok(r.width <= room + 0.01, `${room} ${r.width}`); }
});
