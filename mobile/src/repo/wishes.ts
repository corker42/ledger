import { getDb } from '../db';
import type { TxInput } from './transactions';

export interface Wish {
  id:number; title:string; expected:number; ledger_id:number;
  tx_id:number|null; goal_id:number|null; amount:number|null; date:string|null;
  days:number; paid:number; saved:number;
}

export async function listWishes(ledger:number) {
  const db=await getDb();
  return db.getAllAsync<Wish>(
    `SELECT w.*,t.amount,t.date,
      MAX(1,1+CAST(julianday(date('now','localtime'))-julianday(t.date) AS INTEGER)) days,
      t.amount-COALESCE(r.received,0) paid,
      COALESCE((SELECT SUM(g.amount) FROM goal_contributions g WHERE g.goal_id=w.goal_id),0) saved
     FROM wishes w LEFT JOIN transactions t ON t.id=w.tx_id
     LEFT JOIN claim_receipts r ON r.expense_id=w.tx_id
     WHERE w.ledger_id=? ORDER BY w.tx_id IS NOT NULL,w.id DESC`,ledger);
}

export async function saveWish(ledger:number, title:string, expected:number, id?:number) {
  if (!title.trim() || !Number.isSafeInteger(expected) || expected<=0) throw Error('请填写物品和预计价格');
  const db=await getDb();
  if (id) {
    const updated=await db.runAsync('UPDATE wishes SET title=?,expected=? WHERE id=? AND ledger_id=? AND goal_id IS NULL AND tx_id IS NULL',
      title.trim(), expected,id,ledger);
    if (!updated.changes) throw Error('已关联目标或账单，请刷新清单');
  } else {
    await db.runAsync('INSERT INTO wishes(ledger_id,title,expected) VALUES(?,?,?)',ledger,title.trim(),expected);
  }
}

export async function forgetWish(w: Wish) {
  const db=await getDb();
  await db.runAsync('DELETE FROM wishes WHERE id=? AND ledger_id=?',w.id,w.ledger_id);
}

export async function fundWish(w:Wish, color:string) {
  const db=await getDb();
  await db.withExclusiveTransactionAsync(async tx=>{
    const goal=await tx.runAsync("INSERT INTO goals(name,target_amount,icon,color,mode,plan_params) VALUES(?,?,'gift',?,'flexible','{}')",w.title,w.expected,color);
    const changed=await tx.runAsync(
      'UPDATE wishes SET goal_id=? WHERE id=? AND ledger_id=? AND goal_id IS NULL AND tx_id IS NULL AND title=? AND expected=?',
      goal.lastInsertRowId,w.id,w.ledger_id,w.title,w.expected);
    if (!changed.changes) throw Error('清单已变更，请刷新');
  });
}

export async function finishWish(wishId:number, input:TxInput) {
  if (input.type!=='expense' || input.status!=='done' || !Number.isSafeInteger(input.amount) || input.amount<=0)
    throw Error('请用一笔已支付的支出完成购买');
  const db=await getDb();
  await db.withExclusiveTransactionAsync(async tx=>{
    const result=await tx.runAsync(
      `INSERT INTO transactions(type,amount,category_id,account_id,ledger_id,date,time,note,status,tags,attachments,place)
       VALUES ('expense',?,?,?,?,?,?,?,'done',?,?,?)`,
      input.amount,input.category_id ?? null,input.account_id ?? null,input.ledger_id,input.date,
      input.time??null,input.note??'',JSON.stringify(input.tags??[]),JSON.stringify(input.attachments??[]),input.place??'');
    const changed=await tx.runAsync('UPDATE wishes SET tx_id=? WHERE id=? AND ledger_id=? AND tx_id IS NULL',
      result.lastInsertRowId,wishId,input.ledger_id);
    if (!changed.changes) throw Error('请确认购买时使用原来的账本，且清单没有重复入账');
  });
}

export async function linkPurchase(w:Wish,txId:number) {
  const db=await getDb();
  const changed=await db.runAsync(
    'UPDATE wishes SET tx_id=? WHERE id=? AND ledger_id=? AND tx_id IS NULL AND NOT EXISTS(SELECT 1 FROM wishes WHERE tx_id=?)',
    txId,w.id,w.ledger_id,txId);
  if (!changed.changes) throw Error('这笔账单已经关联过物品');
}

export async function unlinkPurchase(w:Wish) {
  const db=await getDb();
  await db.runAsync('UPDATE wishes SET tx_id=NULL WHERE id=? AND ledger_id=? AND tx_id=?',w.id,w.ledger_id,w.tx_id);
}
