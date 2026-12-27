// Reads the open-source TCGdex card database as plain data. Files are parsed, never executed.
//   git clone --depth 1 https://github.com/tcgdex/cards-database.git tcgdex
//   node scripts/read-catalog.mjs ./tcgdex catalog.json
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';

const [root, outFile] = process.argv.slice(2);
if (!root || !outFile) throw new Error('usage: read-catalog.mjs <tcgdex folder> <output.json>');

let unknown = 0;
const cache = new Map();

function readDefault(file) {
  if (cache.has(file)) return cache.get(file);
  const src = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, false);
  const imports = {};
  const vars = {};
  let result;
  const val = (n) => {
    if (!n) return undefined;
    switch (n.kind) {
      case ts.SyntaxKind.StringLiteral:
      case ts.SyntaxKind.NoSubstitutionTemplateLiteral: return n.text;
      case ts.SyntaxKind.NumericLiteral: return Number(n.text);
      case ts.SyntaxKind.TrueKeyword: return true;
      case ts.SyntaxKind.FalseKeyword: return false;
      case ts.SyntaxKind.NullKeyword: return null;
      case ts.SyntaxKind.AsExpression:
      case ts.SyntaxKind.SatisfiesExpression:
      case ts.SyntaxKind.ParenthesizedExpression: return val(n.expression);
      case ts.SyntaxKind.PrefixUnaryExpression: return -val(n.operand);
      case ts.SyntaxKind.ArrayLiteralExpression: return n.elements.map(val);
      case ts.SyntaxKind.ObjectLiteralExpression: {
        const o = {};
        for (const p of n.properties) {
          if (p.kind === ts.SyntaxKind.PropertyAssignment) o[p.name.text] = val(p.initializer);
          else if (p.kind === ts.SyntaxKind.ShorthandPropertyAssignment) o[p.name.text] = val(p.name);
          else unknown++;
        }
        return o;
      }
      case ts.SyntaxKind.Identifier: {
        if (n.text === 'undefined') return undefined;
        if (n.text in vars) return vars[n.text];
        if (imports[n.text]) {
          const t = path.resolve(path.dirname(file), imports[n.text]) + '.ts';
          if (fs.existsSync(t)) return readDefault(t);
        }
        unknown++;
        return undefined;
      }
      default: unknown++; return undefined;
    }
  };
  for (const st of src.statements) {
    if (ts.isImportDeclaration(st) && st.importClause?.name) imports[st.importClause.name.text] = st.moduleSpecifier.text;
    else if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) vars[d.name.text] = val(d.initializer);
    else if (ts.isExportAssignment(st)) result = val(st.expression);
  }
  if (path.basename(path.dirname(path.dirname(path.dirname(file)))) === '' ) unknown++;
  return result;
}
function readShared(file) { const v = readDefault(file); cache.set(file, v); return v; }

const compact = (v) => {
  const o = { t: v.type };
  if (v.subtype) o.sub = v.subtype;
  if (v.size && v.size !== 'standard') o.size = v.size;
  if (v.stamp?.length) o.st = v.stamp;
  if (v.foil) o.f = v.foil;
  if (v.thirdParty?.tcgplayer) o.tp = v.thirdParty.tcgplayer;
  if (v.thirdParty?.cardmarket) o.cm = v.thirdParty.cardmarket;
  return o;
};

const out = { sets: [], cards: [] };
const stats = {};
for (const [lang, dir] of [['en', 'data'], ['ja', 'data-asia']]) {
  const base = path.join(root, dir);
  const sets = new Map();
  let files = 0, cards = 0;
  for (const serie of fs.readdirSync(base, { withFileTypes: true })) {
    if (!serie.isDirectory()) continue;
    for (const setDir of fs.readdirSync(path.join(base, serie.name), { withFileTypes: true })) {
      if (!setDir.isDirectory()) continue;
      const setFile = path.join(base, serie.name, setDir.name + '.ts');
      if (!fs.existsSync(setFile)) { unknown++; continue; }
      const set = readShared(setFile);
      if (!set?.name?.[lang] || set.serie?.id === 'tcgp') continue; // Pocket cards are digital only
      const rel = typeof set.releaseDate === 'object' ? set.releaseDate?.[lang] ?? Object.values(set.releaseDate ?? {})[0] : set.releaseDate;
      let n = 0;
      for (const f of fs.readdirSync(path.join(base, serie.name, setDir.name))) {
        if (!f.endsWith('.ts')) continue;
        files++;
        const c = readDefault(path.join(base, serie.name, setDir.name, f));
        cache.delete(path.join(base, serie.name, setDir.name, f));
        if (!c?.name?.[lang]) continue;
        let vs = [];
        if (Array.isArray(c.variants)) vs = c.variants.filter((v) => !v.languages || v.languages.includes(lang)).map(compact);
        else if (c.variants) {
          const o = c.variants, has = (k, d) => (typeof o[k] === 'boolean' ? o[k] : d);
          for (const [k, t] of [['normal', 'normal'], ['reverse', 'reverse'], ['holo', 'holo']])
            if (has(k, k === 'normal')) { vs.push({ t }); if (o.firstEdition) vs.push({ t, st: ['1st-edition'] }); if (k === 'normal' && o.wPromo) vs.push({ t, st: ['w-promo'] }); }
        }
        n++; cards++;
        out.cards.push({ lang, set: set.id, num: f.slice(0, -3), name: c.name[lang], rarity: c.rarity ?? null, cat: c.category ?? null, dex: c.dexId ?? null, ill: c.illustrator ?? null, tp: c.thirdParty?.tcgplayer ?? null, cm: c.thirdParty?.cardmarket ?? null, vs });
      }
      if (n) sets.set(set.id, { lang, id: set.id, name: set.name[lang], serieId: set.serie.id, serie: set.serie.name?.[lang] ?? set.serie.name?.en ?? set.serie.id, official: set.cardCount?.official ?? null, release: rel ?? null, abbr: set.abbreviations?.official ?? set.tcgOnline ?? null, n });
    }
  }
  out.sets.push(...sets.values());
  const cs = out.cards.filter((c) => c.lang === lang);
  const any = (k) => cs.filter((c) => c[k] || c.vs.some((v) => v[k])).length;
  stats[lang] = { files, cards, sets: sets.size, noVariants: cs.filter((c) => !c.vs.length).length, tcgplayer: any('tp'), cardmarket: any('cm'), dex: cs.filter((c) => c.dex).length,
    latest: [...sets.values()].sort((a, b) => String(b.release).localeCompare(String(a.release))).slice(0, 4).map((s) => `${s.name} ${s.release} ${s.n}/${s.official}`) };
}
fs.writeFileSync(outFile, JSON.stringify(out));
console.log(JSON.stringify({ stats, unknown }, null, 1));
