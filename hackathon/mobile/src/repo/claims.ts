import { getDb } from '../db';
import type { TxView } from '../db/types';


export const CLAIM_LABELS = { refund: '退款', reimburse: '报销', aa: 'AA 分摊' } as const;
export type ClaimKind = keyof typeof CLAIM_LABELS;
export interface Claim {
  expense_id: number;
  kind: ClaimKind;
  target: number;
  submitted: number;
  memo: string;
  token: string;
}
export interface ClaimRow {
  id: number;
  date: string;
  amount: number;
  note: string;
  category: string | null;
  received: number;
  target: number | null;
  kind: ClaimKind | null;
  submitted: number | null;
  memo: string | null;
}
export function claimStatus(c: Pick<ClaimRow, 'target'|'received'|'submitted'>) {
  if (!c.target) return '历史关联';
  if (!c.submitted) return '待申请';
  if (c.received === c.target) return '已收齐';
  return c.received > 0 ? '部分到账' : '待回款';
}

type Expense = Pick<TxView,'id'|'ledger_id'|'amount'>;

export async function claimFor(expenseId: number) {
  const db = await getDb();
  return db.getFirstAsync<Claim>('SELECT * FROM expense_claims WHERE expense_id=?', [expenseId]);
}

// 旧版只知道实际回款，不猜测当时申请了多少，也不把所有历史回款归作 AA。
export async function listClaims(ledgerId: number) {
  const db = await getDb();
  return db.getAllAsync<ClaimRow>(`
    SELECT e.id,e.date,e.amount,e.note,cat.name AS category,
           c.kind,c.submitted,c.memo,c.target,COALESCE(r.received,0) AS received
    FROM transactions e LEFT JOIN categories cat ON cat.id=e.category_id
    LEFT JOIN expense_claims c ON c.expense_id=e.id
    LEFT JOIN claim_receipts r ON r.expense_id=e.id
    WHERE e.ledger_id=? AND (c.expense_id IS NOT NULL OR r.expense_id IS NOT NULL)
    ORDER BY COALESCE(c.target > COALESCE(r.received,0),0) DESC, e.date DESC, e.id DESC`, [ledgerId]);
}

export async function saveClaim(tx: Expense, input: Pick<Claim,'target'|'kind'|'memo'|'submitted'>, token?: string) {
  if (!Number.isSafeInteger(input.target) || input.target <= 0 || input.target > tx.amount)
    throw new Error('申请金额应在原支出范围内');
  const db = await getDb();
  const values = [input.kind, input.target, input.memo.trim(), input.submitted, tx.id, tx.ledger_id, tx.amount];
  const result = token
    ? await db.runAsync(`UPDATE expense_claims SET kind=?,target=?,memo=?,submitted=?,token=hex(randomblob(16))
          WHERE expense_id IN (SELECT id FROM transactions WHERE id=? AND ledger_id=? AND amount=?) AND token=?`,
        [...values,token])
    : await db.runAsync(`INSERT INTO expense_claims(kind,target,memo,submitted,expense_id)
        SELECT ?,?,?,?,id FROM transactions WHERE id=? AND ledger_id=? AND amount=?`, values);
  if (result.changes !== 1) throw new Error('原账单或回款登记已变化');
}

export async function cancelClaim(claim: Claim) {
  const db = await getDb();
  const result = await db.runAsync('DELETE FROM expense_claims WHERE expense_id=? AND token=?',
    [claim.expense_id,claim.token]);
  if (!result.changes) throw new Error('回款登记已变化');
}

interface Receipt {
  amount: number;
  date: string;
  time: string;
  accountId: number | null;
  note: string;
}

/** 确认新到账时，收入与关联原子写入。已导入或已手记的收入使用 linkIncomes。 */
export async function recordReceipt(tx: Expense, claim: Claim, received: number, input: Receipt) {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > claim.target - received)
    throw new Error('到账金额不能超过待收金额');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(Date.parse(input.date))
      || new Date(input.date).toISOString().slice(0,10) !== input.date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))
    throw new Error('请检查到账日期与时间');
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async txn => {
    const label = CLAIM_LABELS[claim.kind];
    const created = await txn.runAsync(`
      INSERT INTO transactions(type,amount,category_id,account_id,ledger_id,date,time,note,tags)
      SELECT 'income',?,(SELECT id FROM categories WHERE type='income' AND name='报销退款' ORDER BY is_system DESC,id LIMIT 1),
          ?,e.ledger_id,?,?,?,?
      FROM transactions e JOIN expense_claims c ON c.expense_id=e.id
      LEFT JOIN claim_receipts r ON r.expense_id=e.id
      WHERE e.id=? AND e.ledger_id=? AND e.amount=? AND c.token=? AND c.submitted=1 AND
        COALESCE(r.received,0)=? AND (? IS NULL OR EXISTS(SELECT 1 FROM accounts WHERE id=?))`,
      [input.amount,input.accountId,input.date,input.time,input.note.trim() || label+'到账',JSON.stringify([label]),
       tx.id,tx.ledger_id,tx.amount,claim.token,received,input.accountId,input.accountId]);
    if (created.changes !== 1) throw new Error('到账记录或账户已变化');
    await txn.runAsync('INSERT INTO settlement_links(expense_id,income_id,ledger_id) VALUES(?,?,?)',
      [tx.id,created.lastInsertRowId,tx.ledger_id]);
  });
}

