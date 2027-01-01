// 预算仓库：总预算 + 分类预算，支持结余结转与复制上月
import { getDb } from '../db';
import type { Budget, BudgetView } from '../db/types';
import { monthEnd, monthStart, shiftMonth } from '../utils/format';

export async function listBudgets(month: string): Promise<Budget[]> {
  const db = await getDb();
  return db.getAllAsync<Budget>(
    'SELECT * FROM budgets WHERE month = ? ORDER BY category_id IS NOT NULL, category_id',
    [month],
  );
}

/** 某分类（含子分类）在某月的已花金额 */
async function spentOfCategory(month: string, categoryId: number, ledgerId?: number | null) {
  const db = await getDb();
  const row = await db.getFirstAsync<{ s: number }>(
    `SELECT IFNULL(SUM(t.amount), 0) AS s
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN categories p ON p.id = c.parent_id
     WHERE t.type = 'expense' AND t.status = 'done'
       AND t.date >= ? AND t.date <= ?
       AND (t.category_id = ? OR c.parent_id = ? OR p.parent_id = ?)
       AND (? IS NULL OR t.ledger_id = ?)`,
    [
      monthStart(month),
      monthEnd(month),
      categoryId,
      categoryId,
      categoryId,
      ledgerId ?? null,
      ledgerId ?? null,
    ] as never,
  );
  return row?.s ?? 0;
}

async function spentTotal(month: string, ledgerId?: number | null) {
  const db = await getDb();
  const row = await db.getFirstAsync<{ s: number }>(
    `SELECT IFNULL(SUM(amount), 0) AS s FROM transactions
     WHERE type = 'expense' AND status = 'done'
       AND date >= ? AND date <= ?
       AND (? IS NULL OR ledger_id = ?)`,
    [monthStart(month), monthEnd(month), ledgerId ?? null, ledgerId ?? null] as never,
  );
  return row?.s ?? 0;
}

/** 上月结转额：上月预算 − 上月已花，负数不结转 */
async function carryFromPrev(month: string, categoryId: number | null, ledgerId?: number | null) {
  const prev = shiftMonth(month, -1);
  const db = await getDb();
  const row = await db.getFirstAsync<{ amount: number }>(
    `SELECT amount FROM budgets
     WHERE month = ? AND IFNULL(category_id, 0) = IFNULL(?, 0)`,
    [prev, categoryId],
  );
  if (!row) return 0;
  const spent =
    categoryId == null
      ? await spentTotal(prev, ledgerId)
      : await spentOfCategory(prev, categoryId, ledgerId);
  return Math.max(0, row.amount - spent);
}

export async function listBudgetViews(month: string, ledgerId?: number | null): Promise<BudgetView[]> {
  const budgets = await listBudgets(month);
  const out: BudgetView[] = [];
  for (const b of budgets) {
    const spent =
      b.category_id == null
        ? await spentTotal(month, ledgerId)
        : await spentOfCategory(month, b.category_id, ledgerId);
    const carry = b.rollover ? await carryFromPrev(month, b.category_id, ledgerId) : 0;
    let category_name: string | null = null;
    let category_icon: string | null = null;
    let category_color: string | null = null;
    if (b.category_id != null) {
      const cat = await db_Category(b.category_id);
      category_name = cat?.name ?? null;
      category_icon = cat?.icon ?? null;
      category_color = cat?.color ?? null;
    }
    out.push({
      ...b,
      category_name,
      category_icon,
      category_color,
      spent,
      available: b.amount + carry,
    });
  }
  return out;
}

async function db_Category(id: number) {
  const db = await getDb();
  return db.getFirstAsync<{ name: string; icon: string; color: string }>(
    'SELECT name, icon, color FROM categories WHERE id = ?',
    [id],
  );
}

/** 设置预算（同月同分类覆盖） */
export async function setBudget(
  month: string,
  categoryId: number | null,
  amount: number,
  rollover = false,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO budgets (month, category_id, amount, rollover)
     VALUES (?,?,?,?)
     ON CONFLICT(month, IFNULL(category_id, 0))
     DO UPDATE SET amount = excluded.amount, rollover = excluded.rollover`,
    [month, categoryId, amount, rollover ? 1 : 0],
  );
}

export async function deleteBudget(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM budgets WHERE id = ?', [id]);
}

/** 复制上月预算到本月（已存在的跳过） */
export async function copyFromPrevMonth(month: string): Promise<number> {
  const prev = shiftMonth(month, -1);
  const prevBudgets = await listBudgets(prev);
  if (!prevBudgets.length) return 0;
  const existing = await listBudgets(month);
  const key = (b: Budget) => b.category_id ?? 0;
  const has = new Set(existing.map(key));
  const db = await getDb();
  let n = 0;
  await db.withTransactionAsync(async () => {
    for (const b of prevBudgets) {
      if (has.has(key(b))) continue;
      await db.runAsync(
        'INSERT INTO budgets (month, category_id, amount, rollover) VALUES (?,?,?,?)',
        [month, b.category_id, b.amount, b.rollover],
      );
      n++;
    }
  });
  return n;
}

/** 本月剩余可花：总预算可用额 − 已花；没有预算时返回 null */
export async function remainingToSpend(
  month: string,
  ledgerId?: number | null,
): Promise<{ available: number; spent: number; remaining: number; dailyAllowance: number } | null> {
  const views = await listBudgetViews(month, ledgerId);
  return budgetSummary(month, views.find((v) => v.category_id == null));
}

/** Reuse the page's existing snapshot so the meter and daily limit always agree. */
export function budgetSummary(month: string, total?: BudgetView) {
  if (!total) return null;
  const remaining = total.available - total.spent;
  const today = new Date();
  const isCurrentMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}` === month;
  const totalDays = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)),
    0,
  ).getDate();
  const daysLeft = isCurrentMonth ? Math.max(1, totalDays - today.getDate() + 1) : totalDays;
  return {
    available: total.available,
    spent: total.spent,
    remaining,
    dailyAllowance: Math.max(0, Math.floor(remaining / daysLeft)),
  };
}
