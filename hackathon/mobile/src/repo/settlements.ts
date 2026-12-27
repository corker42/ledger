import { getDb } from '../db';
import type { TxView } from '../db/types';

type Expense = Pick<TxView, 'id' | 'ledger_id' | 'amount'>;
export type SettlementItem = Pick<TxView, 'id' | 'date' | 'time' | 'amount' | 'note' | 'category_name' | 'account_name'>;

const ITEM_SELECT = `
  SELECT t.id, t.date, t.time, t.amount, t.note, c.name AS category_name, a.name AS account_name
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN accounts a ON a.id = t.account_id`;

/** 从支出查看全部回款，从回款找到原始支出。 */
export async function settlementItems(tx: Pick<TxView, 'id' | 'type'>): Promise<SettlementItem[]> {
  const db = await getDb();
  const link = tx.type === 'expense'
    ? 's.income_id = t.id WHERE s.expense_id = ?'
    : 's.expense_id = t.id WHERE s.income_id = ?';
  return db.getAllAsync<SettlementItem>(
    `${ITEM_SELECT} JOIN settlement_links s ON ${link} ORDER BY t.date DESC, t.time DESC, t.id DESC`,
    [tx.id],
  );
}

export function settlementTotals(amount: number, incomes: Pick<SettlementItem, 'amount'>[]) {
  const collected = incomes.reduce((total, item) => total + item.amount, 0);
  return { collected, personal: amount - collected };
}

/** 不限制月份，跨月收回的 AA 款也可以关联。 */
export async function settlementCandidates(ledgerId: number, remaining: number, search: string, page: number) {
  const db = await getDb();
  const pageSize = 10;
  const keyword = search.trim();
  const filter = keyword
    ? ' AND (instr(t.note, ?) OR instr(t.date, ?) OR instr(c.name, ?) OR instr(a.name, ?))'
    : '';
  const rows = await db.getAllAsync<SettlementItem>(
    `${ITEM_SELECT}
     WHERE t.ledger_id = ? AND t.type = 'income' AND t.status = 'done' AND t.amount BETWEEN 1 AND ?
       AND NOT EXISTS (SELECT 1 FROM settlement_links s WHERE s.income_id = t.id)
       ${filter}
     ORDER BY t.date DESC, t.time DESC, t.id DESC LIMIT ? OFFSET ?`,
    [ledgerId, remaining, ...(keyword ? Array(4).fill(keyword) : []), pageSize + 1, page * pageSize],
  );
  return { items: rows.slice(0, pageSize), next: rows.length > pageSize };
}

/** 只记关联关系。任何一行金额变化、已被关联或超额时，整组回滚。 */
export async function linkIncomes(expense: Expense, incomes: Pick<SettlementItem, 'id' | 'amount'>[]) {
  if (!incomes.length) throw new Error('请选择要关联的收入');
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const income of incomes) {
      const result = await txn.runAsync(
        `INSERT INTO settlement_links(expense_id, income_id, ledger_id)
         SELECT e.id, i.id, e.ledger_id FROM transactions e JOIN transactions i ON i.ledger_id = e.ledger_id
         WHERE e.id = ? AND e.amount = ? AND i.id = ? AND i.amount = ? AND e.ledger_id = ?`,
        [expense.id, expense.amount, income.id, income.amount, expense.ledger_id],
      );
      if (result.changes !== 1) throw new Error('账单已变更，请重新选择');
    }
  });
}

export async function unlinkIncome(expenseId: number, incomeId: number) {
  const db = await getDb();
  await db.runAsync('DELETE FROM settlement_links WHERE expense_id = ? AND income_id = ?', [expenseId, incomeId]);
}

export async function allSettlementLinksForExport() {
  const db = await getDb();
  return db.getAllAsync<{ ledger_id: number; expense_id: number; income_id: number }>(
    'SELECT ledger_id, expense_id, income_id FROM settlement_links ORDER BY ledger_id, expense_id, income_id',
  );
}
