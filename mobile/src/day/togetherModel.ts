import { sumCents } from '../utils/money';
import { share, type DayEntry } from './types';

export interface Topic {
  id: number;
  name: string;
  group: string;
  dates: Set<string>;
}

export type Duo = readonly [number, number];
export type Side = 0 | 1;

export function indexDays(rows: readonly DayEntry[]) {
  const byDay = new Map<string, DayEntry[]>();
  const byId = new Map<number, Topic>();
  for (const row of rows) {
    const entries = byDay.get(row.date) ?? [];
    entries.push(row);
    byDay.set(row.date, entries);
    if (row.categoryId == null) continue; // Still a day with a recorded expense.
    const id = row.categoryId;
    const topic = byId.get(id) ?? { id, name: row.category, group: row.group, dates: new Set<string>() };
    topic.dates.add(row.date);
    byId.set(id, topic);
  }
  const dates = [...byDay.keys()].sort().reverse();
  const topics = [...byId.values()].sort((a,b) => b.dates.size-a.dates.size || a.id-b.id);
  return { dates, byDay, topics, byId };
}

export type DayIndex = ReturnType<typeof indexDays>;

// Show both the repeats and the exceptions. Avoid ranking thousands of one-off pairs.
export function suggestions(index: DayIndex): Duo[] {
  const candidates = index.topics.slice(0, 20);
  const options: { pair: Duo; score: number }[] = [];
  for (let i=0; i<candidates.length; i++) {
    const a = candidates[i];
    for (const b of candidates.slice(i+1)) {
      const n = index.dates.length;
      const shared = [...b.dates].filter(day => a.dates.has(day)).length;
      const onlyA = a.dates.size - shared;
      const onlyB = b.dates.size - shared;
      const neither = n - shared - onlyA - onlyB;
      const variety = [shared, onlyA, onlyB, neither].filter(count => count > 0).length;
      const score = variety * 10 + Math.min(shared, 4) * 2 + Math.min(onlyA, 2);
      // If one topic happens every day, put it second so both rows can be compared.
      options.push({ pair: a.dates.size === n ? [b.id, a.id] : [a.id, b.id], score });
    }
  }
  return options.sort((a,b) => b.score-a.score).map(x => x.pair);
}

export function pickTopic(pair: Duo, side: Side, id: number): Duo {
  if (id === pair[1-side]) return [pair[1], pair[0]];
  return side === 0 ? [id, pair[1]] : [pair[0], id];
}

export function compareDays(index: DayIndex, pair: Duo) {
  const a = index.byId.get(pair[0]);
  const b = index.byId.get(pair[1]);
  if (!a || !b || a.id === b.id) return null;
  const withA: string[] = [], withoutA: string[] = [];
  // Each local date appears in exactly one row, regardless of the number of receipts.
  for (const day of index.dates) (a.dates.has(day) ? withA : withoutA).push(day);
  const both = withA.filter(day => b.dates.has(day));
  const apart = withA.filter(day => !b.dates.has(day));
  const bOnly = withoutA.filter(day => b.dates.has(day));
  return { a, b, withA, withoutA, both, apart, bOnly };
}

export function nextDate(days: string[], selected: string) {
  return days.length ? days[(days.indexOf(selected)+1) % days.length] : selected;
}

export function percent(hits: number, count: number): string {
  if (!count) return '—';
  const pct = Math.round(hits * 100 / count);
  if (pct === 100 && hits < count) return '>99%';
  if (pct === 0 && hits > 0) return '<1%';
  return pct + '%';
}

export function dayDetail(index: DayIndex, date: string, pair: Duo) {
  const rows = [...(index.byDay.get(date) ?? [])];
  rows.sort((a,b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
  // Preserve time order while always showing the receipts that made the marks.
  const shown = new Set<DayEntry>();
  for (const id of pair) {
    const match = rows.find(row => row.categoryId === id);
    if (match) shown.add(match);
  }
  for (const row of rows) {
    if (shown.size >= 6) break;
    shown.add(row);
  }
  const preview = rows.filter(row => shown.has(row));
  let total: number | null;
  try {
    total = sumCents(rows, share);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    total = null;
  }
  return { rows, preview, total };
}
