import { getDb } from '../db';
import type { Spend } from '../utils/explore';
import { monthEnd, monthStart, shiftMonth } from '../utils/format';

type Entry = Spend & { parent: string | null; root: string | null; type:'income'|'expense'|'transfer'; credited:number|null };
export type TopUp = Spend & { credited:number };
export type LedgerAnswer = Awaited<ReturnType<typeof readExplore>> & {displayCurrency?:'USD'|'CNY'};
type Cap = { month: string; amount: number; rollover: number };

// 和年度报表采用相同口径，已入账的支出按实际流出计算，退款和 AA 回款归收入。
export async function readExplore(ledgerId: number, month: string) {
  if (!Number.isSafeInteger(ledgerId) || ledgerId <= 0) throw new Error('请选择账本');
  if (!/^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('月份无效');
  const db = await getDb();
  const last = shiftMonth(month, -1);
  const [entries, caps, words] = await Promise.all([
    db.getAllAsync<Entry>(
      `SELECT t.id, t.date, t.amount, t.type, t.credited, t.note, t.place, t.tags, t.fx_json,
              CASE WHEN t.credited IS NOT NULL THEN COALESCE(a.name,'储值卡') ELSE COALESCE(c.name, '未分类') END AS category,
              p.name AS parent, g.name AS root
       FROM transactions t
       LEFT JOIN accounts a ON t.to_account_id = a.id
       LEFT JOIN categories c ON t.category_id = c.id
       LEFT JOIN categories p ON c.parent_id = p.id
       LEFT JOIN categories g ON p.parent_id = g.id
       WHERE t.ledger_id = ? AND t.status = 'done'
         AND (t.type IN ('expense','income') OR t.credited IS NOT NULL)
         AND t.date BETWEEN ? AND ?
       ORDER BY t.date DESC, t.time DESC, t.id DESC`,
      [ledgerId, monthStart(last), monthEnd(month)]),
    db.getAllAsync<Cap>(
      'SELECT month, amount, rollover FROM budgets WHERE category_id IS NULL AND month IN (?, ?)',
      [last, month]),
    // 跨月查询仅需当前账本的名称。地点和类别分别去重，不保留彼此关联及交易明细。
    db.getAllAsync<Pick<Entry, 'place' | 'category' | 'parent' | 'root'>>(
      `SELECT DISTINCT COALESCE(NULLIF(trim(place),''),'未填地点') AS place,
              '' AS category, NULL AS parent, NULL AS root
       FROM transactions WHERE ledger_id = ? AND type = 'expense' AND status = 'done'
       UNION ALL
       SELECT DISTINCT '' AS place, COALESCE(c.name,'未分类') AS category,
              p.name AS parent, g.name AS root
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id
       LEFT JOIN categories p ON c.parent_id = p.id
       LEFT JOIN categories g ON p.parent_id = g.id
       WHERE t.ledger_id = ? AND t.type = 'expense' AND t.status = 'done'`, [ledgerId, ledgerId]),
  ]);
  const vocabulary = words.map(({ place, category, parent, root }) => ({
    place, category, ancestors: [parent, root].filter((s): s is string => !!s),
  }));
  const rows: Spend[] = [], previous: Spend[] = [];
  const incomes: Spend[] = [], priorIncomes: Spend[] = [];
  const topups: TopUp[] = [], priorTopups: TopUp[] = [];
  for (const { parent, root, credited, type, ...entry } of entries) {
    const now = entry.date.startsWith(month);
    const row = {
      ...entry, place: entry.place.trim() || '未填地点',
      ancestors: [parent, root].filter((s): s is string => !!s),
    };
    if (type === 'expense') (now ? rows : previous).push(row);
    else if (type === 'income') (now ? incomes : priorIncomes).push(row);
    else if (credited != null) (now ? topups : priorTopups).push({...row,credited});
  }

  // 原应用总预算为全局共用。仅结转上月基础预算扣除本账本上月支出后的正数。
  const cap = caps.find(item => item.month === month);
  const priorCap = caps.find(item => item.month === last)?.amount ?? 0;
  const carry = cap?.rollover ? Math.max(0, priorCap - previous.reduce((n, tx) => n + tx.amount, 0)) : 0;
  return { ledgerId, month, rows, previous, vocabulary, incomes, priorIncomes, topups, priorTopups,
    budget: cap ? cap.amount + carry : null };
}
