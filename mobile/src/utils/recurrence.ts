// 周期规则的日期计算（纯函数，不依赖数据库，便于单测）
import { format } from 'date-fns';
import type { RecurringRule } from '../db/types';
import { addDaysStr, parseDate } from './format';

/**
 * 计算 from（含）之后的下一个发生日。
 * - 月末规则：若当月没有 bymonthday 这一天，则落到当月最后一天
 * - 周规则：以 start 所在周的周一为锚点，每 interval 周循环
 */
export function nextOccurrence(rule: RecurringRule, from: string): string {
  const interval = Math.max(1, rule.interval || 1);
  const start = rule.start_date;
  const d = from < start ? start : from;
  const dayMs = 86400000;

  if (rule.freq === 'daily') {
    const diff = Math.max(
      0,
      Math.round((parseDate(d).getTime() - parseDate(start).getTime()) / dayMs),
    );
    const k = Math.ceil(diff / interval);
    return addDaysStr(start, k * interval);
  }

  if (rule.freq === 'weekly') {
    const days = (rule.byday ?? String(parseDate(start).getDay()))
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    const target = days.length ? days : [parseDate(start).getDay()];

    const mondayOf = (s: string) => {
      const dow = (parseDate(s).getDay() + 6) % 7; // 周一 = 0
      return addDaysStr(s, -dow);
    };
    const anchor = mondayOf(start);

    for (let i = 0; i < 400; i++) {
      const cur = addDaysStr(d, i);
      if (!target.includes(parseDate(cur).getDay())) continue;
      const weeks = Math.round(
        (parseDate(mondayOf(cur)).getTime() - parseDate(anchor).getTime()) / dayMs / 7,
      );
      if (weeks >= 0 && weeks % interval === 0) return cur;
    }
    return d;
  }

  if (rule.freq === 'monthly') {
    const want = rule.bymonthday ?? parseDate(start).getDate();
    let cursor = parseDate(d);
    for (let i = 0; i < 600; i++) {
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      const lastDay = new Date(y, m + 1, 0).getDate();
      const day = Math.min(want, lastDay);
      const candidate = format(new Date(y, m, day), 'yyyy-MM-dd');
      if (candidate >= d) {
        const months =
          (y - parseDate(start).getFullYear()) * 12 + (m - parseDate(start).getMonth());
        if (months >= 0 && months % interval === 0) return candidate;
      }
      cursor = new Date(y, m + 1, 1);
    }
    return d;
  }

  // yearly
  const wantMonth = parseDate(start).getMonth();
  const wantDay = rule.bymonthday ?? parseDate(start).getDate();
  let cursor = parseDate(d);
  for (let i = 0; i < 50; i++) {
    const y = cursor.getFullYear();
    const lastDay = new Date(y, wantMonth + 1, 0).getDate();
    const candidate = format(new Date(y, wantMonth, Math.min(wantDay, lastDay)), 'yyyy-MM-dd');
    if (candidate >= d) {
      const years = y - parseDate(start).getFullYear();
      if (years >= 0 && years % interval === 0) return candidate;
    }
    cursor = new Date(y + 1, 0, 1);
  }
  return d;
}

/** 预览未来 n 次发生日（受 end_date / count_limit 约束） */
export function previewOccurrences(rule: RecurringRule, n = 6): string[] {
  const out: string[] = [];
  let cursor = rule.next_date || rule.start_date;
  const seen = new Set<string>();
  let generated = rule.generated_count ?? 0;

  for (let i = 0; i < n * 4 && out.length < n; i++) {
    if (seen.has(cursor)) break;
    seen.add(cursor);
    if (rule.end_date && cursor > rule.end_date) break;
    if (rule.count_limit != null && generated >= rule.count_limit) break;
    out.push(cursor);
    generated++;
    const next = nextOccurrence(rule, addDaysStr(cursor, 1));
    if (next <= cursor) break;
    cursor = next;
  }
  return out;
}
