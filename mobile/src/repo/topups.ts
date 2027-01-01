import { getDb } from '../db';
import type { Transaction } from '../db/types';
import { createTransaction, type TxInput } from './transactions';

export type TopUpReceipt = {
  row: Transaction & { credited: number };
  createdCard: string | null;
};

export class SimilarTopUp extends Error {}

export async function topUpSummary(ledgerId:number,start:string,end:string) {
  const db=await getDb();
  const row=await db.getFirstAsync<{count:number;paid:number;credited:number}>(
    `SELECT COUNT(*) AS count,COALESCE(SUM(amount),0) AS paid,COALESCE(SUM(credited),0) AS credited
     FROM transactions WHERE ledger_id=? AND date BETWEEN ? AND ?
       AND status='done' AND credited IS NOT NULL`,ledgerId,start,end);
  if(!row||!Number.isSafeInteger(row.paid)||!Number.isSafeInteger(row.credited))throw Error('请缩小统计范围。');
  return {...row,saved:row.credited-row.paid};
}

// The real draft is the only writer. Creating a card and crediting it must succeed together.
export async function postTopUp(input: TxInput, card: {name:string;color:string} | null, allowRepeat=false) {
  if (input.type !== 'transfer' || !input.account_id || (!input.to_account_id && !card) ||
      input.category_id != null || input.fx_json != null || input.credited == null ||
      !Number.isSafeInteger(input.credited) || !Number.isSafeInteger(input.amount) ||
      input.amount <= 0 || input.credited < input.amount || input.credited > 9999999999999 ||
      (card && (input.to_account_id != null || !card.name.trim() || card.name.length>30))) {
    throw Error('请核对充值账户、实付与到账金额。');
  }
  const db = await getDb();
  let saved: TopUpReceipt | undefined;
  await db.withExclusiveTransactionAsync(async tx => {
    const ledger = await tx.getFirstAsync('SELECT 1 FROM ledgers WHERE id=?',input.ledger_id);
    if (!ledger) throw Error('账本已变更，请重新打开。');
    let to = input.to_account_id;
    const name = card?.name.trim() ?? null;
    if (card && name) {
      const result = await tx.runAsync(
        `INSERT INTO accounts(name,type,icon,color,sort_order)
         SELECT ?,'other','card',?,(SELECT COALESCE(MAX(sort_order),-1)+1 FROM accounts)
          WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE name=? COLLATE NOCASE)`,name,card.color,name);
      if (!result.changes) throw Error('已有同名账户，请选择现有账户或换个名称。');
      to = result.lastInsertRowId;
    }
    const accounts = await tx.getFirstAsync<{n:number}>(
      `SELECT COUNT(*) AS n FROM accounts a WHERE a.id IN (?,?) AND a.is_hidden=0
       AND NOT EXISTS (SELECT 1 FROM bill_plans p WHERE p.other_id=a.id)`,input.account_id!,to!);
    if (accounts?.n !== 2) throw Error('请选择两个不同的可用账户。');
    if (!allowRepeat && await tx.getFirstAsync(
      `SELECT 1 FROM transactions WHERE ledger_id=? AND date=? AND account_id=?
       AND to_account_id=? AND credited=? AND amount=? LIMIT 1`,
      input.ledger_id,input.date,input.account_id!,to!,input.credited!,input.amount)) {
      throw new SimilarTopUp('当天已有相同充值');
    }
    const id = await createTransaction({...input,to_account_id:to}, tx);
    const row = await tx.getFirstAsync<TopUpReceipt['row']>('SELECT * FROM transactions WHERE id=?',id);
    if (!row || row.credited == null) throw Error('充值未成功，请重试。');
    saved = {row,createdCard:name};
  });
  if (!saved) throw Error('充值未成功，请重试。');
  return saved;
}

// Only undo a newly posted, unchanged transaction. Files are handled by the regular delete flow.
export async function undoTopUp({row,createdCard}:TopUpReceipt) {
  if (row.attachments !== '[]') throw Error('这笔充值有关联凭证，请在详情中处理。');
  const db = await getDb();
  await db.withExclusiveTransactionAsync(async tx=>{
    const result=await tx.runAsync(
      `DELETE FROM transactions WHERE id=? AND type='transfer' AND ledger_id=? AND date=?
       AND time IS ? AND amount=? AND credited=? AND account_id=? AND to_account_id=?
       AND note=? AND tags=? AND place=? AND status=? AND created_at=? AND updated_at=?
       AND attachments='[]' AND recurring_id IS NULL AND import_ref IS NULL`,
      row.id,row.ledger_id,row.date,row.time,row.amount,row.credited,row.account_id,row.to_account_id,
      row.note,row.tags,row.place??'',row.status,row.created_at,row.updated_at);
    if (result.changes !== 1) throw Error('记录已变化，未撤销。请查看原账单。');
    if (createdCard) {
      await tx.runAsync(
        `DELETE FROM accounts WHERE id=? AND name=? AND type='other' AND initial_balance=0
         AND NOT EXISTS (SELECT 1 FROM transactions WHERE account_id=accounts.id OR to_account_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM entry_templates WHERE account_id=accounts.id OR to_account_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM recurring_rules WHERE account_id=accounts.id OR to_account_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM bill_plans WHERE account_id=accounts.id OR other_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM account_events WHERE account_id=accounts.id)
         AND NOT EXISTS (SELECT 1 FROM holdings WHERE account_id=accounts.id)`,row.to_account_id,createdCard);
    }
  });
}
