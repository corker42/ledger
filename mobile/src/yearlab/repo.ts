import type { SQLiteDatabase } from 'expo-sqlite';
import { getDb } from '../db';
import { makeYear, type Pocket } from './scenario';

const key = 'yearlab:2025:v1';
interface Batch {
  token: string;
  ledger: number;
  pockets: Record<Pocket, number>;
  budgets: { id: number; amount: number }[];
  goal: number;
  deposits: number[];
}

async function readBatch(db: SQLiteDatabase): Promise<Batch | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  if (!row) return null;
  const batch: Batch = JSON.parse(row.value);
  if (!/^yearlab:[a-f0-9]{32}:$/.test(batch.token)) throw new Error('体验数据标识无效。');
  return batch;
}

export async function readYear() {
  const db = await getDb();
  const batch = await readBatch(db);
  if (!batch) return null;
  const summary = await db.getFirstAsync<{ count: number; earned: number; paid: number; returned: number }>(
    `SELECT COUNT(*) AS count,
      COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount END), 0) AS earned,
      COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount END), 0) AS paid,
      COALESCE(SUM(CASE WHEN e.id IS NOT NULL THEN t.amount END), 0) AS returned
     FROM transactions t LEFT JOIN settlement_links s ON s.income_id = t.id
     LEFT JOIN transactions e ON s.expense_id=e.id AND e.import_ref GLOB ? AND e.status='done'
     WHERE t.import_ref GLOB ? AND t.status = 'done'`,
    batch.token + '*', batch.token + '*',
  );
  if (!summary) throw new Error('读取年度概览失败。');
  return { ...summary, ledger: batch.ledger, token: batch.token };
}

async function removeBatch(db: SQLiteDatabase, batch: Batch) {
  const rows = batch.token + '*';
  if (await db.getFirstAsync("SELECT 1 FROM transactions WHERE import_ref GLOB ? AND attachments <> '[]'", rows)) {
    throw new Error('有示例账单添加了凭证。请先另存凭证并解除附件，再试一次。');
  }
  if (await db.getFirstAsync(
    `SELECT 1 FROM settlement_links s
      JOIN transactions e ON e.id=s.expense_id JOIN transactions i ON i.id=s.income_id
      WHERE COALESCE(e.import_ref GLOB ?,0) <> COALESCE(i.import_ref GLOB ?,0)`, rows, rows,
  )) throw new Error('手记账单和示例账单之间有回款关联，请先解除关联。');

  if (await db.getFirstAsync(
    'SELECT 1 FROM transactions t WHERE t.import_ref GLOB ? AND (EXISTS (SELECT 1 FROM expense_claims c WHERE c.expense_id=t.id) OR EXISTS (SELECT 1 FROM wishes w WHERE w.tx_id=t.id))',rows,
  )) throw new Error('有示例账单关联了申请或物品，请先解除关联。');

  // Expo 的独立事务可能使用新连接，不能依赖主连接的级联设置。
  await db.runAsync('DELETE FROM settlement_links WHERE income_id IN (SELECT id FROM transactions WHERE import_ref GLOB ?)', rows);
  await db.runAsync("DELETE FROM settings WHERE key IN (SELECT 'day_uses:'||id FROM transactions WHERE import_ref GLOB ?)",rows);
  await db.runAsync('DELETE FROM transactions WHERE import_ref GLOB ?', rows);
  for (const b of batch.budgets) {
    await db.runAsync('DELETE FROM budgets WHERE id=? AND amount=? AND rollover=0', b.id, b.amount);
  }
  for (const id of batch.deposits) {
    await db.runAsync('DELETE FROM goal_contributions WHERE id=? AND goal_id=?', id, batch.goal);
  }
  await db.runAsync(
    'DELETE FROM goals WHERE id=? AND NOT EXISTS (SELECT 1 FROM goal_contributions WHERE goal_id=goals.id)',
    batch.goal,
  );
  for (const id of Object.values(batch.pockets)) {
    await db.runAsync(
      `DELETE FROM accounts WHERE id=? AND initial_balance=0
         AND NOT EXISTS (SELECT 1 FROM account_events WHERE account_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM entry_templates WHERE account_id=accounts.id OR to_account_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM holdings WHERE account_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM bill_plans WHERE account_id=accounts.id OR other_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM transactions WHERE account_id=accounts.id OR to_account_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM recurring_rules WHERE account_id=accounts.id OR to_account_id=accounts.id)`, id,
    );
  }
  await db.runAsync(
    `DELETE FROM ledgers WHERE id=? AND is_default=0 AND (SELECT COUNT(*) FROM ledgers)>1
       AND NOT EXISTS (SELECT 1 FROM transactions WHERE ledger_id=ledgers.id)
       AND NOT EXISTS (SELECT 1 FROM recurring_rules WHERE ledger_id=ledgers.id)
       AND NOT EXISTS (SELECT 1 FROM entry_templates WHERE ledger_id=ledgers.id)
       AND NOT EXISTS (SELECT 1 FROM wishes WHERE ledger_id=ledgers.id)
       AND NOT EXISTS (SELECT 1 FROM annual_limits WHERE ledger_id=ledgers.id)
       AND NOT EXISTS (SELECT 1 FROM bill_plans WHERE ledger_id=ledgers.id)
       AND NOT EXISTS (SELECT 1 FROM latest_imports WHERE ledger_id=ledgers.id)`, batch.ledger,
  );
  await db.runAsync('DELETE FROM settings WHERE key=?', key);
}

async function addBatch(db: SQLiteDatabase, plan: ReturnType<typeof makeYear>): Promise<Batch> {
  const marker = await db.getFirstAsync<{ token: string }>("SELECT 'yearlab:' || lower(hex(randomblob(16))) || ':' AS token");
  if (!marker) throw new Error('无法创建体验账本。');
  const { token } = marker;
  const categories = await db.getAllAsync<{ name: string; id: number; type: string; parent_id: number | null }>(
    'SELECT id, name, type, parent_id FROM categories WHERE is_system=1 ORDER BY id',
  );
  const category = (name: string, type: string) => {
    // 用户可以改名或删除预置的子项。示例回退到保留的「水果」或「餐饮」，不重建用户删掉的分类。
    if (type === 'expense' && ['苹果', '香蕉', '混合水果', '葡萄'].includes(name)) {
      const food = categories.find(c => c.type === type && c.name === '餐饮' && c.parent_id == null);
      const fruit = food && categories.find(c => c.parent_id === food.id && c.name === '水果');
      if (fruit) return categories.find(c => c.parent_id === fruit.id && c.name === name)?.id ?? fruit.id;
      if (food) return food.id;
    }
    const match = categories.find(c => c.name === name && c.type === type);
    if (!match) throw new Error('缺少分类「' + name + '」，已取消生成。');
    return match.id;
  };

  const existingNames = new Set((await db.getAllAsync<{ name: string }>(
    'SELECT name FROM ledgers UNION SELECT name FROM accounts UNION SELECT name FROM goals',
  )).map(r => r.name));
  const unique = (base: string) => {
    let name = base;
    for (let i = 2; existingNames.has(name); i++) name = base + ' · ' + i;
    return name;
  };
  const ledger = (await db.runAsync(
    "INSERT INTO ledgers(name, icon, sort_order) VALUES (?, 'book', -1)", unique('小禾的 2025'),
  )).lastInsertRowId;
  const pocket = async (name: string, type: string, icon: string) =>
    (await db.runAsync('INSERT INTO accounts(name,type,icon) VALUES(?,?,?)', unique(name), type, icon)).lastInsertRowId;
  const pockets = {
    bank: await pocket('小禾的工资卡', 'bank', 'card'),
    wallet: await pocket('小禾的微信钱包', 'wechat', 'wallet'),
    savings: await pocket('小禾的应急金', 'bank', 'shield-checkmark'),
  };

  const refs = new Map(plan.entries.map((row, index) => [row, token + index]));
  for (let start = 0; start < plan.entries.length; start += 50) {
    const group = plan.entries.slice(start, start + 50);
    const params = group.flatMap(row => [
      row.type, row.amount, row.category ? category(row.category, row.type) : null,
      pockets[row.account], row.to ? pockets[row.to] : null, ledger,
      row.date, row.time, row.note, row.place, JSON.stringify([row.tag]), refs.get(row)!,
    ]);
    await db.runAsync(
      'INSERT INTO transactions(type,amount,category_id,account_id,to_account_id,ledger_id,date,time,note,place,tags,import_ref) VALUES ' +
      group.map(() => '(?,?,?,?,?,?,?,?,?,?,?,?)').join(','), params,
    );
  }
  for (const row of plan.entries) {
    if (!row.returnsTo) continue;
    const result = await db.runAsync(
      `INSERT INTO settlement_links(expense_id,income_id,ledger_id)
       SELECT e.id,i.id,e.ledger_id FROM transactions e JOIN transactions i ON i.ledger_id=e.ledger_id
       WHERE e.ledger_id=? AND e.import_ref=? AND i.import_ref=?`,
      ledger, refs.get(row.returnsTo)!, refs.get(row)!,
    );
    if (result.changes !== 1) throw new Error('回款匹配失败，已取消生成。');
  }

  const budgets: Batch['budgets'] = [];
  for (const b of plan.budgets) {
    const result = await db.runAsync(
      'INSERT INTO budgets(month,category_id,amount) VALUES(?,?,?) ON CONFLICT DO NOTHING',
      b.month, b.category ? category(b.category, 'expense') : null, b.amount,
    );
    if (result.changes) budgets.push({ id: result.lastInsertRowId, amount: b.amount });
  }
  const goal = (await db.runAsync(
    "INSERT INTO goals(name,target_amount,deadline) VALUES (?,3000000,'2026-03-31')", unique('小禾的应急金计划'),
  )).lastInsertRowId;
  const deposits: number[] = [];
  for (const row of plan.entries) {
    if (row.to !== 'savings') continue;
    const deposit = await db.runAsync(
      'INSERT INTO goal_contributions(goal_id,amount,date,note) VALUES (?,?,?,?)',
      goal, row.amount, row.date, '同日工资卡转存，已记转账',
    );
    deposits.push(deposit.lastInsertRowId);
  }
  const batch = { token, ledger, pockets, budgets, goal, deposits };
  await db.runAsync('INSERT INTO settings(key,value) VALUES (?,?)', key, JSON.stringify(batch));
  return batch;
}

export type YearAction = { kind: 'generate' } | { kind: 'reset' | 'clear'; token: string };

export async function changeYear(action: YearAction): Promise<number | null> {
  const db = await getDb();
  const plan = action.kind === 'clear' ? null : makeYear();
  let ledger: number | null = null;
  await db.withExclusiveTransactionAsync(async tx => {
    const prior = await readBatch(tx);
    if (action.kind === 'generate') {
      if (prior) {
        ledger = prior.ledger;
        return;
      }
    } else {
      if (prior?.token !== action.token) throw new Error('体验数据已变化，请重新打开后再试。');
      await removeBatch(tx, prior);
    }
    if (plan) ledger = (await addBatch(tx, plan)).ledger;
  });
  return ledger;
}
