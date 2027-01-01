import { label, t } from '../i18n';
import { sumCents } from '../utils/money';
import { share, type DayEntry, type StageProps } from './types';

export interface BlindDay {
  date: string;
  entries: DayEntry[];
  clues: string[];
  paid: number;
  returned: number;
  net: number;
}

export interface DayPair {
  a: BlindDay;
  b: BlindDay;
  close: boolean;
}

// Keep both itineraries in time order, but make room for the part that differs.
export function previewClues(day: BlindDay, other: BlindDay) {
  if (day.clues.length <= 5) return day.clues;
  const shown = day.clues.slice(0, 4);
  if (shown.every(c => other.clues.includes(c))) {
    const distinctive = day.clues.find(c => !other.clues.includes(c));
    if (distinctive) shown[3] = distinctive;
  }
  return shown;
}

// A note or custom category can contain the price or the original date.
const spoiler = /[0-9¥$€£]|[零〇一二三四五六七八九十百千万两点壹贰叁肆伍陆柒捌玖拾佰仟]+[分角元圆块毛万年月日号]|[周礼拜期][一二三四五六日天]|昨[天晚]|今天|明天|元整|人民币|\b(?:cny|usd|eur|gbp|yuan|dollars?|pounds?|euros?)\b/i;

export function blindClue(entry: DayEntry, title: StageProps['title']): string {
  for (const value of [title(entry), entry.place, label(entry.category), label(entry.group)]) {
    const text = value.replace(/\s+/g, ' ').trim();
    if (text && !spoiler.test(text.normalize('NFKC'))) return text;
  }
  return t('一笔消费', 'Purchase');
}

function toDay(date: string, entries: DayEntry[], title: StageProps['title']): BlindDay {
  entries.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99') || a.id - b.id);
  const paid = sumCents(entries, e => e.amount);
  const returned = sumCents(entries, e => e.received);
  const net = sumCents(entries, share);
  const clues = [...new Set(entries.map(e => blindClue(e, title)))];
  return { date, entries, clues, paid, returned, net };
}

function compareDays(a: BlindDay, b: BlindDay, bClues: Set<string>) {
  const larger = BigInt(Math.max(a.net, b.net));
  const gap = BigInt(Math.abs(a.net - b.net));
  // A 15% band relative to the larger share. Never round the two prices.
  const close = gap * BigInt(100) <= larger * BigInt(15);
  const distance = larger ? Number(gap * BigInt(1000) / larger) : 0;
  let common = 0;
  for (const clue of a.clues) if (bClues.has(clue)) common++;
  // No visible trade-off, even though the total or time might be different.
  if (common === a.clues.length && common === b.clues.length) return null;
  const variety = Math.min(4, a.clues.length - common, b.clues.length - common);
  return { a, b, close, distance, variety };
}

export type PairDeck = {
  days: number;
  pairs: DayPair[];
  invalid: boolean;
};

export function buildPairs(rows: readonly DayEntry[], title: StageProps['title']): PairDeck {
  const byDate = new Map<string, DayEntry[]>();
  const invalid = { days: 0, pairs: [], invalid: true };
  for (const row of rows) {
    if (!Number.isSafeInteger(row.amount) || !Number.isSafeInteger(row.received) ||
        row.received < 0 || row.received > row.amount) return invalid;
    let day = byDate.get(row.date);
    if (!day) byDate.set(row.date, day = []);
    day.push(row);
  }
  let days: BlindDay[];
  try {
    days = Array.from(byDate, ([date, entries]) => toDay(date, entries, title));
  } catch (error) {
    if (error instanceof RangeError) return invalid;
    throw error;
  }
  // Input is the same three-month window as the receipt, one candidate per date.
  days.sort((a, b) => b.date.localeCompare(a.date));
  const sets = days.map(d => new Set(d.clues));
  const candidates: NonNullable<ReturnType<typeof compareDays>>[] = [];
  for (let i = 0; i < days.length; i++) {
    for (let j = i + 1; j < days.length; j++) {
      const pair = compareDays(days[i], days[j], sets[j]);
      if (pair) candidates.push(pair);
    }
  }
  candidates.sort((x, y) => {
    if (x.close !== y.close) return x.close ? -1 : 1;
    if (x.close && x.variety !== y.variety) return y.variety - x.variety;
    return x.distance - y.distance || y.variety - x.variety || y.a.date.localeCompare(x.a.date);
  });
  // Show new dates first. With sparse data allow a shared date, never the same pair.
  const pairs: DayPair[] = [];
  const seen = new Set<string>();
  const pool = candidates.filter(c => c.close === candidates[0]?.close);
  while (pairs.length < 8 && pool.length) {
    const next = pool.findIndex(c => !seen.has(c.a.date) && !seen.has(c.b.date));
    const [pair] = pool.splice(Math.max(next, 0), 1);
    seen.add(pair.a.date);
    seen.add(pair.b.date);
    pairs.push(pair);
  }
  return { days: days.length, pairs, invalid: false };
}

export interface PriceLine {
  id: number | null;
  name: string;
  a: number | null;
  b: number | null;
  gap: number;
}

// Null means absent. Zero means there was an entry and nothing left to pay.
export function priceLines(pair: DayPair): PriceLine[] {
  const lines = new Map<number | null, PriceLine>();
  const groups = new Map<number | null, string>();
  const counts = new Map<string, number>();
  for (const side of ['a', 'b'] as const) {
    for (const row of pair[side].entries) {
      const id = row.categoryId;
      let line = lines.get(id);
      if (!line) {
        const name = label(row.category) || t('未分类', 'Uncategorized');
        counts.set(name, (counts.get(name) ?? 0) + 1);
        groups.set(id, label(row.group));
        line = { id, name, a: null, b: null, gap: 0 };
        lines.set(id, line);
      }
      // The whole-day sum above has already checked the nonnegative upper bound.
      line[side] = (line[side] ?? 0) + share(row);
      line.gap = (line.a ?? 0) - (line.b ?? 0);
    }
  }
  const names = new Set<string>();
  for (const row of lines.values()) {
    const group = groups.get(row.id);
    if (counts.get(row.name)! > 1 && group && group !== row.name) row.name = group + ' · ' + row.name;
    if (names.has(row.name)) row.name += ' (' + row.id + ')';
    names.add(row.name);
  }
  return [...lines.values()].sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
}
