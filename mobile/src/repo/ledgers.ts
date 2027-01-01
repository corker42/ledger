// 账本仓库：多账本分账
import { getDb } from '../db';
import type { Ledger } from '../db/types';

export async function listLedgers(): Promise<Ledger[]> {
  const db = await getDb();
  return db.getAllAsync<Ledger>('SELECT * FROM ledgers ORDER BY sort_order, id');
}

export async function getDefaultLedger(): Promise<Ledger> {
  const db = await getDb();
  const row = await db.getFirstAsync<Ledger>(
    'SELECT * FROM ledgers ORDER BY is_default DESC, sort_order, id LIMIT 1',
  );
  if (!row) throw new Error('没有可用账本');
  return row;
}

export async function createLedger(input: {
  name: string;
  icon?: string;
  color?: string;
}): Promise<number> {
  const db = await getDb();
  const { cnt } = (await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM ledgers',
  )) ?? { cnt: 0 };
  const res = await db.runAsync(
    'INSERT INTO ledgers (name, icon, color, is_default, sort_order) VALUES (?,?,?,0,?)',
    input.name.trim(),
    input.icon ?? 'book',
    input.color ?? '#2F6BFF',
    cnt,
  );
  return res.lastInsertRowId;
}

export async function updateLedger(
  id: number,
  patch: Partial<Pick<Ledger, 'name' | 'icon' | 'color' | 'sort_order'>>,
): Promise<void> {
  const db = await getDb();
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  await db.runAsync(
    `UPDATE ledgers SET ${sets} WHERE id = ?`,
    [...keys.map((k) => patch[k] as unknown), id] as never,
  );
}

export async function setDefaultLedger(id: number): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE ledgers SET is_default = 0');
    await db.runAsync('UPDATE ledgers SET is_default = 1 WHERE id = ?', [id]);
  });
}

/** 删除账本：连同其交易一起删除；至少保留一个账本 */
export async function deleteLedger(id: number): Promise<void> {
  const db = await getDb();
  const { cnt } = (await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM ledgers',
  )) ?? { cnt: 0 };
  if (cnt <= 1) throw new Error('至少保留一个账本');
  await db.withTransactionAsync(async () => {
    const counters = await db.getAllAsync<{ other_id: number }>(
      'SELECT other_id FROM bill_plans WHERE ledger_id=? AND other_id IS NOT NULL', [id]);
    await db.runAsync("DELETE FROM settings WHERE key IN (SELECT 'day_uses:'||id FROM transactions WHERE ledger_id=?)",[id]);
    await db.runAsync('DELETE FROM transactions WHERE ledger_id = ?', [id]);
    await db.runAsync('DELETE FROM settings WHERE key=?',[`day_passes:${id}`]);
    await db.runAsync('DELETE FROM recurring_rules WHERE ledger_id = ?', [id]);
    await db.runAsync('DELETE FROM ledgers WHERE id = ?', [id]);
    for (const { other_id } of counters) {
      await db.runAsync(
        `DELETE FROM accounts WHERE id=? AND initial_balance=0
          AND NOT EXISTS (SELECT 1 FROM transactions WHERE account_id=? OR to_account_id=?)
          AND NOT EXISTS (SELECT 1 FROM bill_plans WHERE account_id=? OR other_id=?)
          AND NOT EXISTS (SELECT 1 FROM entry_templates WHERE account_id=? OR to_account_id=?)
          AND NOT EXISTS (SELECT 1 FROM recurring_rules WHERE account_id=? OR to_account_id=?)
          AND NOT EXISTS (SELECT 1 FROM holdings WHERE account_id=?)
          AND NOT EXISTS (SELECT 1 FROM account_events WHERE account_id=?)`,
        Array(11).fill(other_id));
    }
  });
}

/** 把账本 A 的交易全部并入 B，然后删除 A */
export async function mergeLedger(fromId: number, toId: number): Promise<void> {
  if (fromId === toId) return;
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE entry_templates SET ledger_id=? WHERE ledger_id=?', [toId,fromId]);
    await db.runAsync('UPDATE wishes SET ledger_id=? WHERE ledger_id=?', [toId,fromId]);
    await db.runAsync('UPDATE bill_plans SET ledger_id=? WHERE ledger_id=?', [toId,fromId]);
    await db.runAsync(
      'INSERT INTO annual_limits(ledger_id,year,amount) SELECT ?,year,amount FROM annual_limits WHERE ledger_id=? ON CONFLICT(ledger_id,year) DO UPDATE SET amount=annual_limits.amount+excluded.amount',
      [toId,fromId],
    );
    await db.runAsync('UPDATE transactions SET ledger_id = ? WHERE ledger_id = ?', [toId, fromId]);
    await db.runAsync('UPDATE recurring_rules SET ledger_id = ? WHERE ledger_id = ?', [toId, fromId]);
    // An entry might previously have moved between the two ledgers with a pass in each.
    const sourceKey='day_passes:'+fromId, destinationKey='day_passes:'+toId;
    const source=await db.getFirstAsync<{value:string}>('SELECT value FROM settings WHERE key=?',[sourceKey]);
    if (source) {
      const dest=await db.getFirstAsync<{value:string}>('SELECT value FROM settings WHERE key=?',[destinationKey]);
      const left:unknown=JSON.parse(dest?.value??'[]'), right:unknown=JSON.parse(source.value);
      if (!Array.isArray(left)||!Array.isArray(right)) throw new Error('day_passes_invalid');
      await db.runAsync('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)',
        [destinationKey,JSON.stringify([...new Map([...left,...right].map(ticket=>[JSON.stringify(ticket),ticket])).values()])]);
      await db.runAsync('DELETE FROM settings WHERE key=?',[sourceKey]);
    }
    await db.runAsync('DELETE FROM ledgers WHERE id = ?', [fromId]);
  });
}

export async function countLedgerTransactions(id: number): Promise<number> {
  const db = await getDb();
  const { cnt } = (await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM transactions WHERE ledger_id = ?',
    [id],
  )) ?? { cnt: 0 };
  return cnt;
}
