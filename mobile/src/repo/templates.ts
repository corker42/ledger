import { getDb } from '../db';
import type { TxType, TxView } from '../db/types';
import type { AddTxPreset } from '../components/AddTransactionSheet';

export interface TemplateInput {
  credited?: number | null;
  name: string;
  type: TxType;
  amount: number; // 0 表示每次记账时填写
  category_id: number | null;
  account_id: number | null;
  to_account_id: number | null;
  note: string;
}

export interface EntryTemplate extends TemplateInput {
  ledger_id: number;
  id: number;
  category_name: string | null;
  icon: string | null;
  account_name: string | null;
  to_name: string | null;
}

const SELECT_TEMPLATE = `
 SELECT t.*,c.name AS category_name,c.icon AS icon,a.name AS account_name,b.name AS to_name
 FROM entry_templates t
 LEFT JOIN categories c ON c.id=t.category_id AND c.type=t.type
 LEFT JOIN accounts a ON a.id=t.account_id AND a.is_hidden=0
 LEFT JOIN accounts b ON b.id=t.to_account_id AND b.is_hidden=0
 WHERE t.ledger_id=?`;

export async function listTemplates(ledgerId: number) {
  const db = await getDb();
  return db.getAllAsync<EntryTemplate>(SELECT_TEMPLATE+' ORDER BY t.id DESC', [ledgerId]);
}

// 只提取模板需要的字段。旧凭证、日期、地点、备注、导入单号和回款关系均不会随手记入模板。
export function templateFromTx(tx: TxView): TemplateInput {
  return {
    type:tx.type, amount:tx.amount, note:'',
    ...(tx.credited != null ? { credited:tx.credited } : {}),
    name:tx.credited != null ? '常用充值' : tx.type==='transfer' ? '常用转账' : tx.category_name || (tx.type==='income'?'常用收入':'常用支出'),
    category_id:tx.type==='transfer' ? null : tx.category_id,
    account_id:tx.account_id,
    to_account_id:tx.type==='transfer' ? tx.to_account_id : null,
  };
}

export function needsRepair(t: EntryTemplate) {
  return !!((t.account_id && !t.account_name) ||
    (t.type==='transfer'
      ? (!t.account_name || !t.to_name || t.account_id===t.to_account_id)
      : !t.category_name));
}

export async function templateDraft(ledgerId:number,id:number):Promise<AddTxPreset> {
  const db = await getDb();
  const t = await db.getFirstAsync<EntryTemplate>(SELECT_TEMPLATE+' AND t.id=?', [ledgerId,id]);
  if (!t || needsRepair(t)) throw new Error('请先检查模板的分类或账户，可能已被删除或隐藏。');
  return {
    type:t.type, category_id:t.category_id, ledger_id:ledgerId, amount:t.amount || undefined,
    ...(t.credited != null ? { credited:t.credited } : {}),
    account_id:t.account_id, to_account_id:t.to_account_id, note:t.note,
  };
}

export async function saveTemplate(ledgerId:number,input:TemplateInput,id?:number) {
  const name = input.name.trim();
  if (!name || name.length>40) throw new Error('请填写 1 至 40 个字的模板名称');
  if (!Number.isSafeInteger(input.amount) || input.amount<0 || input.amount>9999999999999)
    throw new Error('请检查模板金额');
  const transfer = input.type==='transfer';
  const category = transfer ? null : input.category_id;
  const dest = transfer ? input.to_account_id : null;
  const source = input.account_id;
  if (transfer && (!source || !dest || source===dest)) throw new Error('转出和转入需要两个不同的可用账户');
  if (!transfer && !category) throw new Error('请选择分类');
  const credit = input.credited ?? null;
  if (credit != null && (!transfer || !Number.isSafeInteger(credit) || credit <= 0 ||
      credit < input.amount || credit > 9999999999999)) throw Error('充值到账金额应大于零且不低于实付');
  const fields = [name,input.type,input.amount,category,source,dest,input.note.trim(),credit];
  const db = await getDb();
  const valid = `EXISTS(SELECT 1 FROM ledgers WHERE id=?)
    AND (? IS NULL OR EXISTS(SELECT 1 FROM categories WHERE id=? AND type=?))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM accounts WHERE id=? AND is_hidden=0))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM accounts WHERE id=? AND is_hidden=0))`;
  const check = [ledgerId,category,category,input.type,source,source,dest,dest];
  const result = id
    ? await db.runAsync(`UPDATE entry_templates SET name=?,type=?,amount=?,category_id=?,account_id=?,to_account_id=?,note=?,credited=?
        WHERE id=? AND ledger_id=? AND `+valid,[...fields,id,ledgerId,...check])
    : await db.runAsync(`INSERT INTO entry_templates(name,type,amount,category_id,account_id,to_account_id,note,credited,ledger_id)
        SELECT ?,?,?,?,?,?,?,?,? WHERE `+valid,[...fields,ledgerId,...check]);
  if (result.changes!==1) throw new Error('模板、账户或分类已变化，请重新选择');
  return id ?? result.lastInsertRowId;
}

export async function removeTemplate(ledgerId:number,id:number) {
  const db = await getDb();
  const result = await db.runAsync('DELETE FROM entry_templates WHERE id=? AND ledger_id=?',[id,ledgerId]);
  if (result.changes!==1) throw new Error('模板已变化');
}
