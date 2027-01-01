// 金额与日期格式化工具
import type {Currency} from './exchange';
import { currencySign, isEnglish, label } from '../i18n';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDaysInMonth,
  isValid,
  parseISO,
  startOfMonth,
  subMonths,
} from 'date-fns';

/* ---------------- 金额（内部单位：分） ---------------- */

/** 「元」输入（字符串或数字）→ 分，四舍五入到整分 */
export function yuanToCents(input: string | number): number {
  const n = typeof input === 'number' ? input : parseFloat(String(input).replace(/,/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function centsToYuan(cents: number): number {
  return (cents || 0) / 100;
}

/** 1234567 → "12,345.67" */
export function formatMoney(cents: number, opts: { sign?: boolean; symbol?: boolean;currency?:Currency } = {}): string {
  const v = (cents || 0) / 100;
  const abs = Math.abs(v);
  const digits = Number.isInteger(abs) && abs >= 10000 ? 0 : 2;
  const body = abs.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const prefix = opts.symbol ? currencySign(opts.currency) : '';
  if (v < 0) return `-${prefix}${body}`;
  if (opts.sign && v > 0) return `+${prefix}${body}`;
  return `${prefix}${body}`;
}

/** 图表/紧凑场景：1234500 → "1.2万" */
export function formatMoneyCompact(cents: number): string {
  const v = (cents || 0) / 100;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (isEnglish() && abs >= 1000) return new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2}).format(v);
  if (abs >= 100000000) return `${sign}${(abs / 100000000).toFixed(2)}亿`;
  if (abs >= 10000) return `${sign}${(abs / 10000).toFixed(abs >= 100000 ? 1 : 2)}万`;
  if (abs >= 1000) return `${sign}${Math.round(abs).toLocaleString('zh-CN')}`;
  return `${sign}${abs % 1 === 0 ? abs.toFixed(0) : abs.toFixed(2)}`;
}

/** 隐藏金额时展示的占位 */
export function maskMoney(text: string, hidden: boolean): string {
  return hidden ? '****' : text;
}

/* ---------------- 日期 ---------------- */

export function todayStr(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function nowTimeStr(): string {
  return format(new Date(), 'HH:mm');
}

export function currentMonthStr(): string {
  return format(new Date(), 'yyyy-MM');
}

/** 'yyyy-MM-dd' → Date（按本地时区解析，避免 UTC 偏移） */
export function parseDate(s: string): Date {
  const d = parseISO(s);
  return isValid(d) ? d : new Date();
}

export function fmtDate(d: Date, pattern = 'yyyy-MM-dd'): string {
  return format(d, pattern);
}

export function monthStart(month: string): string {
  return `${month}-01`;
}

export function monthEnd(month: string): string {
  const d = parseDate(`${month}-01`);
  return format(endOfMonth(d), 'yyyy-MM-dd');
}

export function shiftMonth(month: string, delta: number): string {
  const d = parseDate(`${month}-01`);
  return format(delta >= 0 ? addMonths(d, delta) : subMonths(d, -delta), 'yyyy-MM');
}

export function daysInMonth(month: string): number {
  return getDaysInMonth(parseDate(`${month}-01`));
}

export function monthStartDate(month: string): Date {
  return startOfMonth(parseDate(`${month}-01`));
}

/** 区间内每一天的 'yyyy-MM-dd' */
export function eachDate(start: string, end: string): string[] {
  try {
    return eachDayOfInterval({ start: parseDate(start), end: parseDate(end) }).map((d) =>
      format(d, 'yyyy-MM-dd'),
    );
  } catch {
    return [];
  }
}

export function addDaysStr(date: string, n: number): string {
  return format(addDays(parseDate(date), n), 'yyyy-MM-dd');
}

/** 2026-12-05 → "12月5日" */
export function cnDate(date: string): string {
  return format(parseDate(date), isEnglish()?'MMM d':'M月d日');
}

/** 2026-12-05 → "12/05" */
export function shortDate(date: string): string {
  return format(parseDate(date), 'MM/dd');
}

/** 2026-12-05 → "12月5日 周六" */
export function cnDateWithWeek(date: string): string {
  const d = parseDate(date);
  if (isEnglish()) return format(d,'EEE, MMM d');
  return `${format(d, 'M月d日')} ${WEEKDAYS[d.getDay()]}`;
}

/** 2026-12 → "2026年12月" */
export function cnMonth(month: string): string {
  const d = parseDate(`${month}-01`);
  return format(d, isEnglish()?'MMM yyyy':'yyyy年M月');
}

export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 相对今天的口语化描述 */
export function relativeDay(date: string): string {
  const t = todayStr();
  if (date === t) return label('今天');
  if (date === addDaysStr(t, -1)) return label('昨天');
  if (date === addDaysStr(t, -2)) return label('前天');
  if (date === addDaysStr(t, 1)) return label('明天');
  return cnDateWithWeek(date);
}

/** 周一为一周起点：返回该日期所在周的 7 天 */
export function weekOf(date: string): string[] {
  const d = parseDate(date);
  const dow = (d.getDay() + 6) % 7; // 周一=0
  const start = addDays(d, -dow);
  return Array.from({ length: 7 }, (_, i) => format(addDays(start, i), 'yyyy-MM-dd'));
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}
