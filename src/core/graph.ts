import type { Check, Condition } from './types';

export type Point = { day: string; v: number };
export type Series = { kind: 'market' | 'found'; currency: string; points: Point[] };
export type RangeKey = '1M' | '3M' | '6M' | '1Y' | 'All';
const RANGES: [RangeKey, number][] = [['1M', 30], ['3M', 91], ['6M', 182], ['1Y', 365]];

const at = (day: string) => Date.parse(day); // a bare date is read as UTC, so days are always 24 hours apart
export const daysBetween = (a: string, b: string) => Math.round((at(b) - at(a)) / 86_400_000);
export const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Looked-up prices for exactly this condition or grade, oldest first. */
export const matching = (checks: Check[], i: { condition: Condition; grader: string; grade: string }) =>
  checks.filter((c) => (i.grader ? c.grader === i.grader && c.grade === i.grade : !c.grader && c.condition === i.condition)).slice().sort((a, b) => a.checkedAt.localeCompare(b.checkedAt));

/** Ranges that leave something out but still hold two prices to compare, plus everything. A new graph has none to choose from. */
export function rangesFor(days: string[]): RangeKey[] {
  const first = days[0], last = days[days.length - 1];
  const fit = RANGES.filter(([k, n]) => n < daysBetween(first, last) && days[days.length - 2] >= startOf(k, first, last)).map(([k]) => k);
  return fit.length ? [...fit, 'All'] : [];
}
/** The first day to show. Counted back from the last saved day. */
export function startOf(range: RangeKey, first: string, last: string): string {
  const n = RANGES.find(([k]) => k === range)?.[1];
  if (n === undefined || daysBetween(first, last) <= n) return first;
  return new Date(at(last) - n * 86_400_000).toISOString().slice(0, 10);
}

export type Paid = { v: number; same: boolean } | null;
/** What the copies cost on average, counting only purchases recorded in the graph's own currency. */
export function averagePaid(lots: { qty: number; unitCost: number | null; currency: string | null }[], currency: string): Paid {
  const known = lots.filter((l) => l.unitCost !== null && l.unitCost > 0 && l.currency === currency);
  const n = known.reduce((x, l) => x + l.qty, 0);
  return n ? { v: known.reduce((x, l) => x + l.unitCost! * l.qty, 0) / n, same: known.every((l) => l.unitCost === known[0].unitCost) } : null;
}

export type Drawing = {
  line: { x: number; y: number; day: string; v: number }[]; dots: { x: number; y: number }[];
  paidY: number | null; paidOff: 'above' | 'below' | null;
};
/** Places the points. A cost far from the prices is left off, because fitting it in would flatten the line. */
export function draw(points: Point[], dots: Point[], paid: number | null, width: number, height: number, pad = 9): Drawing {
  const vs = [...points, ...dots].map((p) => p.v); let lo = Math.min(...vs), hi = Math.max(...vs);
  const room = Math.max(hi - lo, hi * 0.15) * 2; const off = paid === null ? null : paid > hi + room ? 'above' : paid < lo - room ? 'below' : null;
  if (paid !== null && !off) { lo = Math.min(lo, paid); hi = Math.max(hi, paid); }
  // A one-cent move on a steady card shouldn't look like a cliff
  const least = Math.max(hi * 0.04, 0.01); if (hi - lo < least) { const mid = (hi + lo) / 2; lo = mid - least / 2; hi = mid + least / 2; }
  const days = [...points, ...dots].map((p) => at(p.day)); const a = Math.min(...days), b = Math.max(...days);
  const x = (d: string) => (b === a ? width / 2 : pad + ((at(d) - a) / (b - a)) * (width - pad * 2)); const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2);
  return { line: points.map((p) => ({ ...p, x: x(p.day), y: y(p.v) })), dots: dots.map((p) => ({ x: x(p.day), y: y(p.v) })), paidY: paid === null || off ? null : y(paid), paidOff: off };
}
export function nearest(line: { x: number }[], x: number): number {
  let best = 0; for (let i = 1; i < line.length; i++) if (Math.abs(line[i].x - x) < Math.abs(line[best].x - x)) best = i; return best;
}
/** "10%", or "under 1%" for a change that would round to nothing. */
export function percent(from: number, to: number): string { const p = Math.round((Math.abs(to - from) / from) * 100); return p ? `${p}%` : 'under 1%'; }
