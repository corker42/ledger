// 交易仓库：CRUD、筛选、汇总统计
import { activeCurrency, getDb } from '../db';
import type {
  CategoryStat,
  DailyStat,
  PeriodSummary,
  TagStat,
  Transaction,
  TxFilter,
  TxStatus,
  TxType,
  TxView,
} from '../db/types';

// An edit can finish in the same millisecond as the previous one. Always advance the
// version used for optimistic undo, even when the device clock has moved backwards.
const NEXT_UPDATE = `max(strftime('%Y-%m-%d %H:%M:%f','now','localtime'),
  coalesce(strftime('%Y-%m-%d %H:%M:%f',updated_at,'+0.001 seconds'),''))`;

const VIEW_SELECT = `
  SELECT t.*,
         c.name  AS category_name,
         c.icon  AS category_icon,
         c.color AS category_color,
         p.id    AS parent_category_id,
         p.name  AS parent_category_name,
         COALESCE(g.id, p.id, c.id) AS root_category_id,
         COALESCE(g.name, p.name, c.name) AS root_category_name,
         a.name  AS account_name,
         a.icon  AS account_icon,
         a2.name AS to_account_name,
         l.name  AS ledger_name
  FROM transactions t
  LEFT JOIN categories c  ON c.id  = t.category_id
  LEFT JOIN categories p  ON p.id  = c.parent_id
  LEFT JOIN categories g  ON g.id  = p.parent_id
  LEFT JOIN accounts   a  ON a.id  = t.account_id
  LEFT JOIN accounts   a2 ON a2.id = t.to_account_id
  LEFT JOIN ledgers    l  ON l.id  = t.ledger_id
`;

export interface TxInput {
  type: TxType;
  amount: number; // 分
  credited?: number | null;
  fx_json?: string | null;
  category_id?: number | null;
  account_id?: number | null;
  to_account_id?: number | null;
  ledger_id: number;
  date: string;
  time?: string | null;
  note?: string;
  status?: TxStatus;
  tags?: string[];
  /** 附件文件名数组（相对名，真实文件在沙盒 attachments/ 目录） */
  attachments?: string[];
  place?: string;
  recurring_id?: number | null;
}

async function checkMoney(input:Partial<TxInput>) {
  if (input.amount !== undefined && (!Number.isSafeInteger(input.amount) || input.amount < 0)) throw RangeError('金额无效');
  if (input.fx_json != null) {
    const {readFx} = await import('../utils/exchange');
    if (!input.amount || !readFx(input.fx_json,input.amount,activeCurrency())) throw Error('原币金额、汇率与账本金额不一致。');
  }
}

export async function createTransaction(input: TxInput, connection?: Awaited<ReturnType<typeof getDb>>): Promise<number> {
  const db = connection ?? await getDb();
  await checkMoney(input);
  const res = await db.runAsync(
    `INSERT INTO transactions
       (type, amount, category_id, account_id, to_account_id, ledger_id, date, time, note, status, tags, attachments, recurring_id, place, credited, fx_json)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    input.type,
    input.amount,
    input.category_id ?? null,
    input.account_id ?? null,
    input.to_account_id ?? null,
    input.ledger_id,
    input.date,
    input.time ?? null,
    input.note ?? '',
    input.status ?? 'done',
    JSON.stringify(input.tags ?? []),
    JSON.stringify(input.attachments ?? []),
    input.recurring_id ?? null,
    input.place?.trim() ?? '',
    input.credited ?? null,
    input.fx_json ?? null,
  );
  return res.lastInsertRowId;
}

export async function updateTransaction(
  id: number,
  patch: Partial<Omit<TxInput, 'ledger_id'>> & { ledger_id?: number },
): Promise<void> {
  const db = await getDb();
  await checkMoney(patch);
  const guard = patch.amount !== undefined && patch.fx_json === undefined ? ' AND fx_json IS NULL' : '';
  const body: Record<string, unknown> = { ...patch };
  if (Array.isArray(body.tags)) body.tags = JSON.stringify(body.tags);
  if (Array.isArray(body.attachments)) body.attachments = JSON.stringify(body.attachments);
  const keys = Object.keys(body);
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  try {
    const result = await db.runAsync(
      `UPDATE transactions SET ${sets}, updated_at = ${NEXT_UPDATE} WHERE id = ?${guard}`,
      [...keys.map((k) => body[k]), id] as never,
    );
    if (result.changes !== 1) throw new Error('账单已变化，请重新打开。');
  } catch (err) {
    if (String(err).includes('linked_plan_edit')) throw new AmountConflict('本笔关联分期或借还款，请到计划中核对。');
    if (String(err).includes('invalid_settlement_edit')) {
      throw new Error('已关联 退款、报销或 AA 回款。请先解除关联，或检查回款总额是否超过支出。');
    }
    if (patch.ledger_id != null && String(err).includes('FOREIGN KEY') && await db.getFirstAsync(
      'SELECT 1 FROM settlement_links WHERE ledger_id <> ? AND (expense_id = ? OR income_id = ?)',
      [patch.ledger_id, id, id],
    )) {
      throw new Error('请先解除 AA 关联，再将这笔记录移到其他账本。');
    }
    throw err;
  }
}

type AmountSnapshot = Pick<Transaction,
  'id' | 'ledger_id' | 'type' | 'status' | 'date' | 'amount' | 'updated_at' | 'created_at'
>;

export class AmountConflict extends Error {}

/** 快改和撤销共用一次条件更新，返回刚写入的版本。旧弹窗不能覆盖后来的账单。 */
export async function changeTxAmount(expected: AmountSnapshot, amount: number): Promise<AmountSnapshot> {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new RangeError('金额无效');
  const db = await getDb();
  try {
    const changed = await db.getFirstAsync<AmountSnapshot>(
      `UPDATE transactions
         SET amount = ?, updated_at = ${NEXT_UPDATE}
       WHERE id = ? AND ledger_id = ? AND type = ? AND status = ? AND date = ?
         AND credited IS NULL AND fx_json IS NULL
         AND amount = ? AND updated_at = ? AND created_at = ?
       RETURNING id, ledger_id, type, status, date, amount, updated_at, created_at`,
      [amount, expected.id, expected.ledger_id, expected.type, expected.status, expected.date,
        expected.amount, expected.updated_at, expected.created_at],
    );
    if (!changed) throw new AmountConflict('账单已变化，请核对最新记录。');
    return changed;
  } catch (err) {
    if (String(err).includes('linked_plan_edit')) throw new AmountConflict('本笔关联分期或借还款，请到计划中核对。');
    if (String(err).includes('invalid_settlement_edit')) {
      throw new AmountConflict('金额与已关联的 退款、报销或 AA 回款冲突，请先核对回款。');
    }
    throw err;
  }
}

/**
 * 删除交易，并连带清掉它的附件文件。
 * 只删库里记录会留下孤儿图片，长期攒下去备份会越来越大。
 */
export async function deleteTransaction(id: number): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ attachments: string }>(
    'SELECT attachments FROM transactions WHERE id = ?',
    [id],
  );
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
    await db.runAsync('DELETE FROM settings WHERE key = ?', ['day_uses:'+id]);
  });
  if (row) {
    const { deleteAttachmentFiles, parseAttachments } = await import('../utils/attachments');
    deleteAttachmentFiles(parseAttachments(row.attachments));
  }
}

export async function deleteTransactions(ids: number[]): Promise<void> {
  if (!ids.length) return;
  const db = await getDb();
  const ph = ids.map(() => '?').join(',');
  const rows = await db.getAllAsync<{ attachments: string }>(
    `SELECT attachments FROM transactions WHERE id IN (${ph})`,
    ids as never,
  );
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM transactions WHERE id IN (${ph})`, ids as never);
    await db.runAsync(`DELETE FROM settings WHERE key IN (${ph})`, ids.map(id=>'day_uses:'+id));
  });
  if (rows.length) {
    const { deleteAttachmentFiles, parseAttachments } = await import('../utils/attachments');
    deleteAttachmentFiles(rows.flatMap((r) => parseAttachments(r.attachments)));
  }
}

export async function getTransaction(id: number): Promise<TxView | null> {
  const db = await getDb();
  return db.getFirstAsync<TxView>(`${VIEW_SELECT} WHERE t.id = ?`, [id]);
}

/** 把筛选条件编译成 WHERE 子句 */
function buildWhere(f: TxFilter): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (f.ledgerId != null) {
    clauses.push('t.ledger_id = ?');
    params.push(f.ledgerId);
  }
  if (f.onlyTopUps) clauses.push('t.credited IS NOT NULL');
  if (f.excludeTopUps) clauses.push('t.credited IS NULL');
  if (f.type && f.type !== 'all') {
    clauses.push('t.type = ?');
    params.push(f.type);
  }
  if (f.status && f.status !== 'all') {
    clauses.push('t.status = ?');
    params.push(f.status);
  }
  if (f.accountId != null) {
    clauses.push('(t.account_id = ? OR t.to_account_id = ?)');
    params.push(f.accountId, f.accountId);
  }
  if (f.categoryId != null) {
    if (f.includeChildren === false) {
      clauses.push('t.category_id = ?');
      params.push(f.categoryId);
    } else {
      clauses.push('(t.category_id = ? OR c.parent_id = ? OR p.parent_id = ?)');
      params.push(f.categoryId, f.categoryId, f.categoryId);
    }
  }
  if (f.startDate) {
    clauses.push('t.date >= ?');
    params.push(f.startDate);
  }
  if (f.endDate) {
    clauses.push('t.date <= ?');
    params.push(f.endDate);
  }
  if (f.minAmount != null) {
    clauses.push('t.amount >= ?');
    params.push(f.minAmount);
  }
  if (f.maxAmount != null) {
    clauses.push('t.amount <= ?');
    params.push(f.maxAmount);
  }
  if (f.tag) {
    clauses.push('t.tags LIKE ?');
    params.push(`%"${f.tag}"%`);
  }
  if (f.keyword && f.keyword.trim()) {
    const columns = ['t.note', 't.place', 'c.name', 'p.name', 'g.name', 't.tags',
      "CASE WHEN t.credited IS NOT NULL THEN '充值 储值 Top up' ELSE '' END"];
    const kw = `%${f.keyword.trim().replace(/[!%_]/g, '!$&')}%`;
    clauses.push('(' + columns.map(column => `${column} LIKE ? ESCAPE '!'`).join(' OR ') + ')');
    params.push(...columns.map(() => kw));
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export async function listTransactions(f: TxFilter = {}): Promise<TxView[]> {
  const db = await getDb();
  const { where, params } = buildWhere(f);
  const limit = f.limit ?? 500;
  const offset = f.offset ?? 0;
  return db.getAllAsync<TxView>(
    `${VIEW_SELECT} ${where} ORDER BY t.date DESC, t.time DESC, t.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset] as never,
  );
}

export interface FilteredDay extends DailyStat {
  count: number;
  pending: number;
}

export async function filteredDailyStats(f: TxFilter): Promise<FilteredDay[]> {
  const db = await getDb();
  const { where, params } = buildWhere(f);
  const status = f.status === 'pending' ? 'pending' : 'done';
  return db.getAllAsync<FilteredDay>(
    `SELECT t.date, COUNT(*) AS count, SUM(t.status='pending') AS pending,
       SUM(CASE WHEN t.type='income' AND t.status=? THEN t.amount ELSE 0 END) AS income,
       SUM(CASE WHEN t.type='expense' AND t.status=? THEN t.amount ELSE 0 END) AS expense
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN categories p ON p.id = c.parent_id
     LEFT JOIN categories g ON g.id = p.parent_id
     ${where} GROUP BY t.date ORDER BY t.date`,
    [status, status, ...params] as never,
  );
}

export async function countTransactions(f: TxFilter = {}): Promise<number> {
  const db = await getDb();
  const { where, params } = buildWhere(f);
  const row = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN categories p ON p.id = c.parent_id
     LEFT JOIN categories g ON g.id = p.parent_id
     ${where}`,
    params as never,
  );
  return row?.cnt ?? 0;
}

/* ---------------- 汇总统计 ---------------- */

export interface RangeOpts {
  start: string;
  end: string;
  ledgerId?: number | null;
}

export async function periodSummary(o: RangeOpts): Promise<PeriodSummary> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ income: number; expense: number; cnt: number }>(
    `SELECT
       IFNULL(SUM(CASE WHEN type = 'income'  THEN amount ELSE 0 END), 0) AS income,
       IFNULL(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense,
       COUNT(*) AS cnt
     FROM transactions
     WHERE date >= ? AND date <= ? AND status = 'done'
       AND (? IS NULL OR ledger_id = ?)`,
    [o.start, o.end, o.ledgerId ?? null, o.ledgerId ?? null] as never,
  );
  const income = row?.income ?? 0;
  const expense = row?.expense ?? 0;
  return { income, expense, net: income - expense, txCount: row?.cnt ?? 0 };
}

export async function dailyStats(o: RangeOpts): Promise<DailyStat[]> {
  const db = await getDb();
  return db.getAllAsync<DailyStat>(
    `SELECT date,
       IFNULL(SUM(CASE WHEN type = 'income'  THEN amount ELSE 0 END), 0) AS income,
       IFNULL(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense
     FROM transactions
     WHERE date >= ? AND date <= ? AND status = 'done'
       AND (? IS NULL OR ledger_id = ?)
     GROUP BY date ORDER BY date`,
    [o.start, o.end, o.ledgerId ?? null, o.ledgerId ?? null] as never,
  );
}

type CategoryScope = RangeOpts & {
  type: 'expense' | 'income';
  depth?: 1 | 2 | 3;
  /** 二级构成传一级 ID，三级构成传二级 ID。省略则查看全账本对应层级。 */
  parentId?: number;
};

export type CategoryBucket = CategoryStat & { has_children: 0 | 1 };

// 报表与明细共用同一条分类路径。父级直接记账的记录保留在原分类，
// 不能算入任意子分类，也不能在下钻时消失。
function categoryScope(o: CategoryScope) {
  const first = 'COALESCE(g.id, p.id, c.id)';
  const second = 'CASE WHEN g.id IS NOT NULL THEN p.id ELSE c.id END';
  const depth = o.depth ?? 1;
  const group = depth === 1 ? first : depth === 2 ? second : 'c.id';
  const scoped = depth > 1 && o.parentId != null;
  return {
    group,
    filter: scoped ? `AND (${depth === 2 ? first : second}) = ?` : '',
    params: scoped ? [o.parentId!] : [],
  };
}

export async function categoryStats(o: CategoryScope): Promise<CategoryBucket[]> {
  const db = await getDb();
  const scope = categoryScope(o);
  const rows = await db.getAllAsync<Omit<CategoryBucket, 'ratio'>>(
    `SELECT bucket.id AS category_id,
            COALESCE(bucket.name, '未分类') AS name,
            COALESCE(bucket.icon, 'help-circle') AS icon,
            COALESCE(bucket.color, '#8B95A5') AS color,
            ${(o.depth ?? 1) === 1 ? 'bucket.id' : 'bucket.parent_id'} AS parent_id,
            MAX(CASE WHEN c.id != bucket.id THEN 1 ELSE 0 END) AS has_children,
            SUM(t.amount) AS amount, COUNT(*) AS count
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN categories p ON p.id = c.parent_id
     LEFT JOIN categories g ON g.id = p.parent_id
     LEFT JOIN categories bucket ON bucket.id = ${scope.group}
     WHERE t.date >= ? AND t.date <= ? AND t.status = 'done' AND t.type = ?
       AND (? IS NULL OR t.ledger_id = ?) ${scope.filter}
     GROUP BY bucket.id
     ORDER BY amount DESC, bucket.id`,
    [o.start, o.end, o.type, o.ledgerId ?? null, o.ledgerId ?? null, ...scope.params] as never,
  );

  const total = rows.reduce((s, r) => s + r.amount, 0);
  return rows.map((r) => ({ ...r, ratio: total > 0 ? r.amount / total : 0 }));
}

/** 标签统计（仅统计有标签的交易） */
export async function tagStats(o: RangeOpts & { type: 'income' | 'expense' }): Promise<TagStat[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ tags: string; amount: number }>(
    `SELECT tags, amount FROM transactions
     WHERE date >= ? AND date <= ? AND status = 'done' AND tags != '[]' AND type = ?
       AND (? IS NULL OR ledger_id = ?)`,
    [o.start, o.end, o.type, o.ledgerId ?? null, o.ledgerId ?? null] as never,
  );
  const map = new Map<string, TagStat>();
  for (const r of rows) {
    let tags: string[] = [];
    try {
      tags = JSON.parse(r.tags);
    } catch {
      tags = [];
    }
    if (!Array.isArray(tags)) continue;
    for (const tag of new Set(tags)) {
      if (typeof tag !== 'string' || !tag.trim()) continue;
      const cur = map.get(tag) ?? { tag, amount: 0, count: 0 };
      cur.amount += r.amount;
      cur.count += 1;
      map.set(tag, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

/** 最近用过的「分类 + 金额 + 备注」组合，用于记账页的快捷模板 */
export async function recentTemplates(ledgerId: number, limit = 8): Promise<TxView[]> {
  const db = await getDb();
  return db.getAllAsync<TxView>(
    `${VIEW_SELECT}
     WHERE t.id IN (
       SELECT MAX(id) FROM transactions
         WHERE ledger_id = ? AND type != 'transfer' AND status = 'done' AND fx_json IS NULL
       GROUP BY type, category_id, amount
     )
     ORDER BY t.date DESC, t.id DESC
     LIMIT ?`,
    [ledgerId, limit],
  );
}

/** 某分类在给定区间内的明细（报表下钻） */
export async function categoryDrilldown(
  o: CategoryScope & {
    categoryId: number | null;
    /** 最多取多少条；不传则不限制（导出场景才需要全量） */
    limit?: number;
    offset?: number;
  },
): Promise<TxView[]> {
  const db = await getDb();
  const scope = categoryScope(o);
  const params: unknown[] = [
    o.start, o.end, o.type, o.categoryId, o.ledgerId ?? null, o.ledgerId ?? null, ...scope.params,
  ];
  const limitClause = o.limit != null ? ' LIMIT ? OFFSET ?' : '';
  if (o.limit != null) params.push(o.limit, o.offset ?? 0);
  return db.getAllAsync<TxView>(
    `${VIEW_SELECT}
     WHERE t.date >= ? AND t.date <= ? AND t.status = 'done' AND t.type = ?
       AND (${scope.group}) IS ?
       AND (? IS NULL OR t.ledger_id = ?) ${scope.filter}
     ORDER BY t.date DESC, t.time DESC, t.id DESC${limitClause}`,
    params as never,
  );
}

/** 待确认（先用后付）交易 */
export async function listPending(ledgerId?: number | null): Promise<TxView[]> {
  return listTransactions({ status: 'pending', ledgerId: ledgerId ?? null, limit: 200 });
}

/** 把待确认交易批量标记为已入账 */
export async function confirmPending(ids: number[]): Promise<void> {
  if (!ids.length) return;
  const db = await getDb();
  const ph = ids.map(() => '?').join(',');
  await db.runAsync(
    `UPDATE transactions SET status = 'done', updated_at = ${NEXT_UPDATE}
     WHERE status = 'pending' AND id IN (${ph})`,
    ids as never,
  );
}

/** 全部交易（用于导出） */
export async function allTransactionsForExport(): Promise<TxView[]> {
  const db = await getDb();
  return db.getAllAsync<TxView>(`${VIEW_SELECT} ORDER BY t.date, t.id`);
}

export type { Transaction };
