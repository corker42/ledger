// 账户仓库：余额由「初始余额 + 已入账流水」实时计算，不做冗余存储。
import { getDb } from '../db';
import type { Account, AccountType, AccountWithBalance } from '../db/types';
import { todayStr } from '../utils/format';

const BALANCE_SQL = `
  a.initial_balance
  + IFNULL((SELECT SUM(delta) FROM account_events WHERE account_id=a.id), 0)
  + IFNULL((SELECT SUM(t.amount) FROM transactions t
            WHERE t.account_id = a.id AND t.status = 'done' AND t.type = 'income'), 0)
  - IFNULL((SELECT SUM(t.amount) FROM transactions t
            WHERE t.account_id = a.id AND t.status = 'done' AND t.type = 'expense'), 0)
  + IFNULL((SELECT SUM(COALESCE(t.credited,t.amount)) FROM transactions t
            WHERE t.to_account_id = a.id AND t.status = 'done' AND t.type = 'transfer'), 0)
  - IFNULL((SELECT SUM(t.amount) FROM transactions t
            WHERE t.account_id = a.id AND t.status = 'done' AND t.type = 'transfer'), 0)
`;

const PENDING_SQL = `
  IFNULL((SELECT SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END)
            FROM transactions t
            WHERE t.account_id = a.id AND t.status = 'pending'), 0)
  - IFNULL((SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END)
            FROM transactions t
            WHERE t.account_id = a.id AND t.status = 'pending'), 0)
`;

export interface AccountWithPending extends AccountWithBalance {
  pending: number; // 待入账净额（支出为正，表示未来会减少余额）
}

export async function listAccounts(includeHidden = false, editingTxId?: number): Promise<AccountWithPending[]> {
  const db = await getDb();
  const sql = `
    SELECT a.*, (${BALANCE_SQL}) AS balance, (${PENDING_SQL}) AS pending
    FROM accounts a
    ${includeHidden ? '' : `WHERE (a.is_hidden = 0 AND NOT EXISTS (
      SELECT 1 FROM bill_plans p WHERE p.other_id=a.id))
      OR EXISTS (SELECT 1 FROM bill_plan_entries e JOIN transactions t ON t.id=e.tx_id
        WHERE e.tx_id=? AND a.id IN (t.account_id,t.to_account_id))`}
    ORDER BY a.sort_order, a.id
  `;
  return db.getAllAsync<AccountWithPending>(sql, includeHidden ? [] : [editingTxId ?? -1]);
}

export async function getAccount(id: number): Promise<AccountWithPending | null> {
  const db = await getDb();
  return db.getFirstAsync<AccountWithPending>(
    `SELECT a.*, (${BALANCE_SQL}) AS balance, (${PENDING_SQL}) AS pending
     FROM accounts a WHERE a.id = ?`,
    [id],
  );
}

export interface AccountInput {
  name: string;
  type: AccountType;
  icon?: string;
  color?: string;
  initial_balance?: number;
  include_networth?: boolean;
}

export async function createAccount(input: AccountInput): Promise<number> {
  const db = await getDb();
  const { cnt } = (await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM accounts',
  )) ?? { cnt: 0 };
  const res = await db.runAsync(
    `INSERT INTO accounts (name, type, icon, color, initial_balance, include_networth, sort_order)
     VALUES (?,?,?,?,?,?,?)`,
    input.name.trim(),
    input.type,
    input.icon ?? 'wallet',
    input.color ?? '#8B95A5',
    input.initial_balance ?? 0,
    input.include_networth === false ? 0 : 1,
    cnt,
  );
  return res.lastInsertRowId;
}

export async function updateAccount(
  id: number,
  patch: Partial<{
    name: string;
    type: AccountType;
    icon: string;
    color: string;
    initial_balance: number;
    include_networth: number;
    is_hidden: number;
    sort_order: number;
  }>,
): Promise<void> {
  const db = await getDb();
  const keys = Object.keys(patch);
  if (!keys.length) return;
  if (keys.some(k => ['initial_balance', 'type', 'include_networth'].includes(k))) {
    const linked = await db.getFirstAsync<Account>(
      "SELECT a.* FROM accounts a JOIN bill_plans p ON p.other_id=a.id WHERE p.kind='loan' AND a.id=?", [id]);
    if (linked && ((patch.initial_balance ?? linked.initial_balance) !== linked.initial_balance ||
        (patch.type ?? linked.type) !== linked.type ||
        (patch.include_networth ?? linked.include_networth) !== linked.include_networth)) {
      throw Error('借还款专用账户不允许改动初始余额、类型或净资产设置。');
    }
  }
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  await db.runAsync(
    `UPDATE accounts SET ${sets} WHERE id = ?`,
    [...keys.map((k) => (patch as Record<string, unknown>)[k]), id] as never,
  );
}

/** 仅删除未绑定持仓或计划的账户。单条 DELETE 使用外键清空流水账户，失败整体回滚。 */
export async function deleteAccount(id: number): Promise<void> {
  const db = await getDb();
  const result = await db.runAsync(
    `DELETE FROM accounts WHERE id=?
     AND NOT EXISTS (SELECT 1 FROM transactions WHERE credited IS NOT NULL
                     AND (account_id=accounts.id OR to_account_id=accounts.id))
     AND NOT EXISTS (SELECT 1 FROM holdings WHERE account_id=accounts.id)
     AND NOT EXISTS (SELECT 1 FROM bill_plans p
       LEFT JOIN bill_plan_entries e ON e.plan_id=p.id
       LEFT JOIN transactions t ON t.id=e.tx_id
       WHERE p.other_id=accounts.id OR p.account_id=accounts.id
          OR t.account_id=accounts.id OR t.to_account_id=accounts.id)`, [id]);
  if (!result.changes) throw Error('该账户关联了持仓或还款计划，或有充值流水，请保留账户或设置为隐藏。');
}

/** 净资产：只统计勾选了「计入净资产」的账户 */
export async function netWorth(): Promise<{ total: number; assets: number; debts: number }> {
  const list = await listAccounts(true);
  let assets = 0;
  let debts = 0;
  for (const a of list) {
    if (!a.include_networth) continue;
    if (a.balance >= 0) assets += a.balance;
    else debts += -a.balance;
  }
  return { total: assets - debts, assets, debts };
}

/** 对账独立记在账户上。以单条 SQL 读取最新余额并写入差额，重复确认不会再调一遍。 */
export async function reconcileAccount(
  id: number,
  targetBalance: number,
  date = todayStr(),
  note = '余额核对',
): Promise<number | null> {
  if (!Number.isSafeInteger(targetBalance)) throw Error('请填写有效余额。');
  const db = await getDb();
  const result = await db.runAsync(
    `INSERT INTO account_events(account_id,delta,date,note)
     SELECT a.id, ? - (${BALANCE_SQL}), ?, ? FROM accounts a
     WHERE a.id=? AND (${BALANCE_SQL})<>?
       AND NOT EXISTS (SELECT 1 FROM bill_plans WHERE kind='loan' AND other_id=a.id)
       AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.status='done' AND t.date>?
         AND (t.account_id=a.id OR t.to_account_id=a.id))`,
    [targetBalance,date,note,id,targetBalance,date]);
  if (result.changes) return result.lastInsertRowId;
  const account = await getAccount(id);
  if (!account) throw Error('账户已删除。');
  if (await db.getFirstAsync(
    "SELECT 1 FROM transactions WHERE status='done' AND date>? AND (account_id=? OR to_account_id=?) LIMIT 1",
    [date,id,id])) throw Error('有晚于核对日的已入账流水。请先核对这些未来流水，将未发生的账单改为待确认。');
  if (account.balance !== targetBalance) throw Error('借还款账户请在还款计划中处理。');
  return null;
}

export async function accountEvents(id: number) {
  return (await getDb()).getAllAsync<{
    id: number; note: string; delta: number; date: string; holding_id: number | null;
  }>('SELECT * FROM account_events WHERE account_id=? ORDER BY id DESC LIMIT 50', [id]);
}

export async function undoReconciliation(id: number, eventId: number) {
  const result = await (await getDb()).runAsync(
    `DELETE FROM account_events WHERE account_id=? AND id=? AND holding_id IS NULL
       AND id=(SELECT MAX(id) FROM account_events WHERE account_id=?)`, [id,eventId,id]);
  if (!result.changes) throw Error('余额已变动，请重新核对。');
}

/** 账户流水（用于账户详情页） */
export async function accountTransactions(id: number, limit = 100) {
  const db = await getDb();
  return db.getAllAsync<{
    id: number;
    type: string;
    amount: number;
    date: string;
    note: string;
    status: string;
    category_name: string | null;
    category_icon: string | null;
    category_color: string | null;
  }>(
    `SELECT t.id, t.type, t.amount, t.date, t.note, t.status,
            c.name AS category_name, c.icon AS category_icon, c.color AS category_color
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.account_id = ? OR t.to_account_id = ?
     ORDER BY t.date DESC, t.id DESC
     LIMIT ?`,
    [id, id, limit],
  );
}
