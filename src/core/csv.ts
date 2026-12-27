import { CONDITIONS, type Condition, type Lang } from './types';
import { parseAmount } from './money';

export const csvCell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; // stops spreadsheets running it as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const t = text.replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/, 1)[0];
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : (first.match(/\t/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? '\t' : ',';
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quoted) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export type ImportRow = {
  line: number; name: string; set: string; num: string; denom: string | null; lang: Lang; printing: string; condition: Condition; grader: string; grade: string;
  qty: number; cost: number | null; currency: string; acquiredAt: string | null; notes: string | null; cardId: string | null; variantKey: string | null; location: string | null;
};

/** Column names used by this app and by common collection exports. */
const COLS: Record<string, string[]> = {
  cardId: ['card id'], variantKey: ['printing id'], name: ['product name', 'card name', 'name', 'card', 'title'], set: ['set', 'set name', 'expansion', 'edition name', 'series'],
  num: ['card number', 'number', 'collector number', 'card #', 'no', 'no.', '#'], lang: ['language', 'lang'], printing: ['printing', 'variance', 'variant', 'finish', 'foil', 'version'],
  condition: ['card condition', 'condition'], grade: ['grade'], grader: ['grader', 'grading company'], qty: ['quantity', 'qty', 'count', 'total quantity', 'amount', 'add to quantity'],
  cost: ['average cost paid', 'cost', 'purchase price', 'price paid', 'cost paid', 'unit cost', 'buy price'], currency: ['cost currency', 'purchase currency', 'currency'],
  date: ['acquired', 'date added', 'purchase date', 'acquired date', 'date'], notes: ['notes', 'note', 'comments'], location: ['location'], category: ['category', 'game', 'tcg', 'product line'],
};

export function parseCondition(s: string): Condition | null {
  const t = s.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!t) return null;
  if ((CONDITIONS as readonly string[]).includes(t)) return t as Condition;
  if (/^(M|MINT|NEAR MINT|NM[-/ ]?M|NM\+|GEM)/.test(t)) return 'NM';
  if (/^(LIGHT|EX|SP|SLIGHT|LP)/.test(t)) return 'LP';
  if (/^(MODERATE|GD|GOOD|MP|PLAYED)/.test(t)) return 'MP';
  if (/^(HEAV|POOR|HP|PL)/.test(t)) return 'HP';
  if (/^(DAM|DM|D$)/.test(t)) return 'DMG';
  return null;
}

export function readImport(text: string): { rows: ImportRow[]; problems: string[] } {
  const table = parseCsv(text);
  const problems: string[] = [];
  if (table.length < 2) return { rows: [], problems: ['The file has no rows to import.'] };
  const head = table[0].map((h) => h.trim().toLowerCase().replace(/\s*\(.*\)$/, ''));
  const col: Record<string, number> = {};
  for (const [k, names] of Object.entries(COLS)) { col[k] = -1; for (const n of names) { const i = head.indexOf(n); if (i >= 0) { col[k] = i; break; } } }
  if (col.name < 0 && col.cardId < 0) return { rows: [], problems: ['No card name column found.'] };
  const rows: ImportRow[] = [];
  table.slice(1).forEach((r, idx) => {
    const g = (k: string) => (col[k] >= 0 ? (r[col[k]] ?? '').trim().replace(/^'(?=[=+\-@])/, '') : '');
    const line = idx + 2;
    const cat = g('category').toLowerCase();
    if (cat && !cat.includes('pok')) { problems.push(`Line ${line}: skipped, not a Pokémon card (${g('category')}).`); return; }
    const qty = g('qty') ? Number(g('qty')) : 1;
    if (!Number.isSafeInteger(qty) || qty <= 0) { problems.push(`Line ${line}: skipped, quantity "${g('qty')}" is not a whole number above zero.`); return; }
    const cost = parseAmount(g('cost'));
    if (cost === undefined) problems.push(`Line ${line}: cost "${g('cost')}" could not be read and was left blank.`);
    let grader = g('grader').toUpperCase(), grade = g('grade');
    const gm = grade.match(/^(PSA|BGS|CGC|TAG|SGC|ACE)\s*([\d.]+)/i);
    if (gm) { grader = gm[1].toUpperCase(); grade = gm[2]; }
    if (!grader || /ungraded|raw|^none$/i.test(grade)) { grader = ''; grade = ''; }
    const rawName = g('name');
    const nm = (g('num') || rawName.match(/(?:^|[\s-]+)([A-Z]{0,4}\d+\/[A-Z]{0,4}\d+)/)?.[1] || '').replace(/^#/, '');
    const [num, denom] = nm.split('/').map((s) => s.trim());
    const cond = parseCondition(g('condition'));
    if (!cond && g('condition') && !grader) problems.push(`Line ${line}: condition "${g('condition')}" not recognized, set to NM. Please check it.`);
    const date = g('date'); const iso = date && !Number.isNaN(Date.parse(date)) ? new Date(Date.parse(date)).toISOString().slice(0, 10) : null;
    rows.push({
      line, name: rawName.replace(/\s+-\s+[A-Z]{0,4}\d+\/[A-Z]{0,4}\d+.*$/, '').replace(/\s*\([^)]*\)\s*$/, '').trim(), set: g('set'), num: num ?? '', denom: denom ?? null,
      lang: /^(ja|jp|jpn|japanese)/i.test(g('lang')) || /japan/i.test(g('category') + g('set')) ? 'ja' : 'en', printing: g('printing'), condition: cond ?? 'NM', grader, grade, qty,
      cost: cost ?? null, currency: g('currency').toUpperCase() || 'USD', acquiredAt: iso, notes: g('notes') || null, cardId: g('cardId') || null, variantKey: g('variantKey') || null, location: g('location') || null,
    });
  });
  return { rows, problems };
}
