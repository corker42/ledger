import { getDb } from '../db';
import { pad2, shiftMonth } from '../utils/format';

function checkYear(year: string) {
  if (!/^(19|20|21)\d{2}$/.test(year)) throw new Error('年份无效');
}

export async function saveAnnualLimit(ledgerId: number, year: string, amount: number | null) {
  checkYear(year);
  const db = await getDb();
  if (amount == null) {
    await db.runAsync('DELETE FROM annual_limits WHERE ledger_id=? AND year=?', ledgerId, year);
    return;
  }
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('请输入有效预算');
  await db.runAsync(
    `INSERT INTO annual_limits (ledger_id, year, amount) VALUES(?,?,?)
     ON CONFLICT(ledger_id,year) DO UPDATE SET amount=excluded.amount`,
    ledgerId, year, amount);
}

// v1.7 月预算为全局共用，结转只看上个月的基础预算和本账本实际支出，不能累计滚动。
export async function annualOverview(ledgerId: number, year: string) {
  checkYear(year);
  const db = await getDb();
  const prev = shiftMonth(year + '-01', -1);
  const [limit, months, spending] = await Promise.all([
    db.getFirstAsync<{ amount: number }>(
      'SELECT amount FROM annual_limits WHERE ledger_id=? AND year=?', ledgerId, year),
    db.getAllAsync<{ month: string; amount: number; rollover: number }>(
      'SELECT month,amount,rollover FROM budgets WHERE category_id IS NULL AND month BETWEEN ? AND ?',
      prev, year + '-12'),
    db.getAllAsync<{ month: string; income: number; expense: number }>(
      `SELECT substr(date,1,7) AS month,
        SUM(CASE WHEN type='income' THEN amount ELSE 0 END) AS income,
        SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) AS expense
       FROM transactions WHERE ledger_id=? AND status='done' AND date BETWEEN ? AND ?
       GROUP BY substr(date,1,7)`,
      ledgerId, prev + '-01', year + '-12-31'),
  ]);
  const byMonth = new Map(months.map(m => [m.month, m]));
  const actual = new Map(spending.map(m => [m.month, m]));
  let income = 0, expense = 0;
  const rows = Array.from({ length: 12 }, (_, i) => {
    const month = year + '-' + pad2(i + 1);
    const budget = byMonth.get(month);
    const old = shiftMonth(month, -1);
    const carry = budget?.rollover ? Math.max(0, (byMonth.get(old)?.amount ?? 0) - (actual.get(old)?.expense ?? 0)) : 0;
    const earned = actual.get(month)?.income ?? 0;
    const spent = actual.get(month)?.expense ?? 0;
    income += earned;
    expense += spent;
    return { month, earned, spent, carry, available: budget ? budget.amount + carry : null };
  });
  return { year, ledgerId, limit: limit?.amount ?? null, rows, income, expense };
}

export async function copyMonthBudgets(source: string, target: string) {
  const valid = /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/;
  if (!valid.test(source) || !valid.test(target) || source === target) throw new Error('请选择两个不同的月份');
  const db = await getDb();
  const result = await db.runAsync(
    `INSERT INTO budgets(month, category_id, amount, rollover)
      SELECT ?, category_id, amount, rollover FROM budgets
        WHERE month=? ON CONFLICT(month, IFNULL(category_id,0)) DO NOTHING`,
    target, source);
  return result.changes;
}

