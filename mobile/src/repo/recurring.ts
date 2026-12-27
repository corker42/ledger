// 周期记账仓库：规则 + 到期自动生成
import { getDb } from '../db';
import type { RecurringRule, RecurringRuleView, TxType } from '../db/types';
import { addDaysStr, todayStr } from '../utils/format';
import { createTransaction } from './transactions';
import { nextOccurrence, previewOccurrences } from '../utils/recurrence';
export { nextOccurrence, previewOccurrences };
import { getSetting, setSetting } from './settings';

export interface RecurringInput {
  title: string;
  type: TxType;
  amount: number;
  category_id?: number | null;
  account_id?: number | null;
  to_account_id?: number | null;
  ledger_id: number;
  note?: string;
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval?: number;
  byday?: string | null;
  bymonthday?: number | null;
  start_date: string;
  end_date?: string | null;
  count_limit?: number | null;
}

export async function listRuleViews(): Promise<RecurringRuleView[]> {
  const db = await getDb();
  return db.getAllAsync<RecurringRuleView>(
    `SELECT r.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
            a.name AS account_name
     FROM recurring_rules r
     LEFT JOIN categories c ON c.id = r.category_id
     LEFT JOIN accounts   a ON a.id = r.account_id
     ORDER BY r.enabled DESC, r.next_date`,
  );
}

export async function createRule(input: RecurringInput): Promise<number> {
  const db = await getDb();
  const res = await db.runAsync(
    `INSERT INTO recurring_rules
       (title, type, amount, category_id, account_id, to_account_id, ledger_id, note,
        freq, interval, byday, bymonthday, start_date, end_date, count_limit, next_date, enabled)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
    input.title.trim(),
    input.type,
    input.amount,
    input.category_id ?? null,
    input.account_id ?? null,
    input.to_account_id ?? null,
    input.ledger_id,
    input.note ?? '',
    input.freq,
    Math.max(1, input.interval ?? 1),
    input.byday ?? null,
    input.bymonthday ?? null,
    input.start_date,
    input.end_date ?? null,
    input.count_limit ?? null,
    input.start_date,
  );
  return res.lastInsertRowId;
}

export async function updateRule(
  id: number,
  patch: Partial<RecurringInput & { enabled: number; next_date: string; generated_count: number }>,
): Promise<void> {
  const db = await getDb();
  const keys = Object.keys(patch);
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  await db.runAsync(
    `UPDATE recurring_rules SET ${sets} WHERE id = ?`,
    [...keys.map((k) => (patch as Record<string, unknown>)[k]), id] as never,
  );
}

export async function deleteRule(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM recurring_rules WHERE id = ?', [id]);
}

export async function toggleRule(id: number, enabled: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE recurring_rules SET enabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
}

export interface RunResult {
  generated: number;
  rules: { id: number; title: string; count: number }[];
}

/**
 * 补齐所有已到期的周期账单。
 * 幂等：每条规则按 next_date 逐次推进，直到越过 today。
 */
export async function runDueRecurring(today: string = todayStr()): Promise<RunResult> {
  const db = await getDb();
  const rules = await db.getAllAsync<RecurringRule>(
    'SELECT * FROM recurring_rules WHERE enabled = 1 AND next_date <= ? ORDER BY next_date',
    [today],
  );

  const result: RunResult = { generated: 0, rules: [] };

  for (const rule of rules) {
    let cursor = rule.next_date;
    let generated = rule.generated_count;
    let made = 0;

    for (let guard = 0; guard < 500; guard++) {
      if (cursor > today) break;
      if (rule.end_date && cursor > rule.end_date) break;
      if (rule.count_limit != null && generated >= rule.count_limit) break;

      await createTransaction({
        type: rule.type,
        amount: rule.amount,
        category_id: rule.category_id,
        account_id: rule.account_id,
        to_account_id: rule.to_account_id,
        ledger_id: rule.ledger_id,
        date: cursor,
        note: rule.note || rule.title,
        status: 'done',
        tags: ['周期记账'],
        recurring_id: rule.id,
      });
      generated += 1;
      made += 1;

      const next = nextOccurrence(rule, addDaysStr(cursor, 1));
      if (next <= cursor) break;
      cursor = next;
    }

    if (made > 0) {
      const finished =
        (rule.end_date != null && cursor > rule.end_date) ||
        (rule.count_limit != null && generated >= rule.count_limit);
      await db.runAsync(
        'UPDATE recurring_rules SET next_date = ?, generated_count = ?, enabled = ? WHERE id = ?',
        [cursor, generated, finished ? 0 : 1, rule.id],
      );
      result.generated += made;
      result.rules.push({ id: rule.id, title: rule.title, count: made });
    }
  }

  await setSetting('last_recurring_run', today);
  return result;
}

/** 应用启动时调用：每天最多真正执行一次 */
export async function runDueOncePerDay(): Promise<RunResult | null> {
  const today = todayStr();
  const last = await getSetting('last_recurring_run', '');
  if (last === today) return null;
  return runDueRecurring(today);
}
