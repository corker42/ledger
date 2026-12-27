import { getDb } from '../db';
import type { CategoryNode } from '../db/types';
import { guessCategoryName, type DraftTx } from '../utils/importer';

type BillState = 'existing' | 'repeated' | 'unverified' | 'new';
export interface ImportCheck {
  states: BillState[];
  inLedger: number;
  inFile: number;
  missing: number;
}

export interface LatestImport {
  token: string;
  ledger_id: number;
  ledger_name: string;
  source: DraftTx['source'];
  created_at: string;
  imported: number;
  eligible: number;
}

const placeholders = (size: number) => Array(size).fill('?').join(',');

// 只比较同账本同平台的交易号。同一分钟同金额也可能是两笔真实消费。
export async function previewBills(ledger: number, rows: DraftTx[]): Promise<ImportCheck> {
  const db = await getDb();
  const unique = new Set<string>();
  for (const row of rows) if (row.reference) unique.add(row.reference);
  const refs = [...unique];
  const existing = new Set<string>();
  for (let start = 0; start < refs.length; start += 500) {
    const group = refs.slice(start, start + 500);
    const matches = await db.getAllAsync<{ import_ref: string }>(
      'SELECT import_ref FROM transactions WHERE ledger_id = ? AND import_ref IN (' + placeholders(group.length) + ')',
      [ledger, ...group],
    );
    for (const match of matches) existing.add(match.import_ref);
  }
  const result: ImportCheck = { states: [], inLedger: 0, inFile: 0, missing: 0 };
  for (const { reference } of rows) {
    if (!reference) {
      result.states.push('unverified');
      result.missing++;
    } else if (!unique.delete(reference)) {
      // 每个单号只核对首次出现的一行，避免把同一行计入两种重复。
      result.states.push('repeated');
      result.inFile++;
    } else if (existing.has(reference)) {
      result.states.push('existing');
      result.inLedger++;
    } else {
      result.states.push('new');
    }
  }
  return result;
}

function categoryLookup(tree: CategoryNode[]) {
  const map = new Map<string, number>();
  for (const parent of tree) {
    map.set(parent.name, parent.id);
    for (const child of parent.children) map.set(child.name, child.id);
  }
  return map;
}

export async function importBills(ledger: number, rows: DraftTx[], expenses: CategoryNode[], incomes: CategoryNode[]) {
  const db = await getDb();
  const expense = categoryLookup(expenses);
  const income = categoryLookup(incomes);
  const ids: number[] = [];
  await db.withExclusiveTransactionAsync(async (txn) => {
    // 独立连接的外键设置可能不同，显式确认目标账本仍存在。
    if (!(await txn.getFirstAsync('SELECT 1 FROM ledgers WHERE id = ?', [ledger]))) {
      throw new Error('账本已变更，请重新选择');
    }
    for (let start = 0; start < rows.length; start += 64) {
      const values: (number | string | null)[] = [];
      const group = rows.slice(start, start + 64);
      const sql = group.map((draft) => {
        const isIn = draft.type === 'income';
        const map = isIn ? income : expense;
        const categoryId = map.get(guessCategoryName(draft) ?? '') ?? map.get(isIn ? '其他收入' : '其他') ?? null;
        const tags = draft.source === 'generic' ? ['导入'] : ['导入', draft.source === 'wechat' ? '微信支付' : '支付宝'];
        values.push(draft.type, draft.amount, categoryId, ledger, draft.date, draft.time,
          draft.note.slice(0, 300), JSON.stringify(tags), draft.reference || null);
        return '(?,?,?,?,?,?,?,?,?)';
      });
      // 即使预览之后发生变化，也只登记本次实际插入的 id。
      const added = await txn.getAllAsync<{ id: number }>(
        'INSERT INTO transactions(type,amount,category_id,ledger_id,date,time,note,tags,import_ref) VALUES ' +
          sql.join(',') + ' ON CONFLICT(ledger_id,import_ref) WHERE import_ref IS NOT NULL DO NOTHING RETURNING id',
        values,
      );
      for (const row of added) ids.push(row.id);
    }

    if (!ids.length) return;
    await txn.runAsync('DELETE FROM import_undo_rows WHERE ledger_id = ?', [ledger]);
    await txn.runAsync(
      'INSERT OR REPLACE INTO latest_imports(ledger_id, source, imported) VALUES (?,?,?)',
      [ledger, rows[0].source, ids.length],
    );
    for (let start = 0; start < ids.length; start += 500) {
      const group = ids.slice(start, start + 500);
      const tracked = await txn.runAsync(
        'INSERT INTO import_undo_rows(tx_id, ledger_id) SELECT id, ledger_id FROM transactions ' +
        'WHERE ledger_id = ? AND id IN (' + placeholders(group.length) + ')',
        [ledger, ...group],
      );
      if (tracked.changes !== group.length) throw new Error('无法完整记录撤销信息，导入已取消');
    }
  });
  return { imported: ids.length, duplicate: rows.length - ids.length };
}

export async function listLatestImports(): Promise<LatestImport[]> {
  const db = await getDb();
  return db.getAllAsync<LatestImport>(
    `SELECT b.*, l.name AS ledger_name,
       (SELECT COUNT(*) FROM import_undo_rows r JOIN transactions t ON t.id = r.tx_id
         WHERE r.ledger_id = b.ledger_id AND t.ledger_id = b.ledger_id AND t.attachments = '[]') AS eligible
     FROM latest_imports b JOIN ledgers l ON b.ledger_id = l.id
     ORDER BY b.created_at DESC, b.ledger_id`,
  );
}

// 只撤销确认框对应的批次。确认后若有任何记录失去资格，回滚整次撤销并要求重新核对。
export async function undoImport(batch: LatestImport): Promise<number> {
  const db = await getDb();
  const stale = '可撤销记录已变化，请重新核对';
  await db.withExclusiveTransactionAsync(async (txn) => {
    const current = await txn.getFirstAsync(
      'SELECT 1 FROM latest_imports WHERE ledger_id = ? AND token = ?',
      [batch.ledger_id, batch.token],
    );
    if (!current || !batch.eligible) throw new Error(stale);
    const removed = await txn.runAsync(
      `DELETE FROM transactions WHERE ledger_id = ? AND attachments = '[]'
         AND id IN (SELECT tx_id FROM import_undo_rows WHERE ledger_id = ?)`,
      [batch.ledger_id, batch.ledger_id],
    );
    if (removed.changes !== batch.eligible) throw new Error(stale);
    await txn.runAsync('DELETE FROM import_undo_rows WHERE ledger_id = ?', [batch.ledger_id]);
    await txn.runAsync('DELETE FROM latest_imports WHERE ledger_id = ?', [batch.ledger_id]);
  });
  return batch.eligible;
}
