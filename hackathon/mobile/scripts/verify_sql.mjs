// 在 Node 内置 SQLite 上实跑 schema 与关键查询，验证 SQL 正确性。
// 用法：node scripts/verify_sql.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const schemaSrc = readFileSync(join(here, '../src/db/schema.ts'), 'utf8');

/* ---------- 静态守卫：IFNULL 只接受 2 个参数 ---------- */
const repoDir = join(here, '../src/repo');
let badIfnull = 0;
for (const f of readdirSync(repoDir)) {
  if (!f.endsWith('.ts')) continue;
  const src = readFileSync(join(repoDir, f), 'utf8');
  for (const m of src.matchAll(/IFNULL\(([^()]*)\)/g)) {
    const args = m[1].split(',').length;
    if (args > 2) {
      console.error(`❌ ${f} 里有 ${args} 参数的 IFNULL（应改用 COALESCE）: ${m[0]}`);
      badIfnull++;
    }
  }
}
if (badIfnull) process.exit(1);
console.log('✅ 静态守卫：没有多参数 IFNULL');

// 从 schema.ts 里抽取所有反引号 SQL 语句
const statements = [...schemaSrc.matchAll(/`([^`]*(?:CREATE|ALTER|INDEX|INSERT|PRAGMA)[^`]*)`/g)].map(
  (m) => m[1].trim(),
);
if (statements.length < 10) throw new Error(`只抽到 ${statements.length} 条语句，抽取逻辑可能失效`);

const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON;');

let n = 0;
for (const s of statements) {
  if (/^CREATE INDEX/i.test(s) && !/IF NOT EXISTS/.test(s)) continue; // 只执行带 IF NOT EXISTS 的
  try {
    db.exec(s);
    n++;
  } catch (e) {
    console.error('❌ 建表失败:\n', s.slice(0, 200), '\n', e.message);
    process.exit(1);
  }
}
console.log(`✅ schema 执行成功（${n} 条语句）`);

/* ---------- 种子数据 ---------- */
db.exec(`INSERT INTO ledgers (name, icon, color, is_default) VALUES ('日常账本','book','#2F6BFF',1)`);
const insCat = db.prepare(
  `INSERT INTO categories (name, type, parent_id, icon, color, sort_order, is_system) VALUES (?,?,?,?,?,?,1)`,
);
const food = insCat.run('餐饮', 'expense', null, 'restaurant', '#FF7A45', 0).lastInsertRowid;
const lunch = insCat.run('午餐', 'expense', food, 'fast-food', '#FF7A45', 0).lastInsertRowid;
const salary = insCat.run('工资', 'income', null, 'cash', '#12B76A', 0).lastInsertRowid;
const base = insCat.run('基本工资', 'income', salary, 'wallet', '#12B76A', 0).lastInsertRowid;

const insAcc = db.prepare(
  `INSERT INTO accounts (name, type, icon, color, initial_balance, include_networth, sort_order) VALUES (?,?,?,?,?,?,?)`,
);
const cash = insAcc.run('现金', 'cash', 'cash', '#12B76A', 100000, 1, 0).lastInsertRowid;
const bank = insAcc.run('银行卡', 'bank', 'card', '#7A5AF8', 500000, 1, 1).lastInsertRowid;
const credit = insAcc.run('信用卡', 'credit', 'card-outline', '#F04438', 0, 1, 2).lastInsertRowid;

const insTx = db.prepare(
  `INSERT INTO transactions (type, amount, category_id, account_id, to_account_id, ledger_id, date, note, status, tags)
   VALUES (?,?,?,?,?,1,?,?,?,?)`,
);
insTx.run('expense', 3500, lunch, cash, null, '2026-12-01', '午饭', 'done', '[]');
insTx.run('expense', 12000, lunch, credit, null, '2026-12-02', '聚餐', 'done', '["报销"]');
insTx.run('income', 1200000, base, bank, null, '2026-12-05', '工资', 'done', '[]');
insTx.run('transfer', 50000, null, bank, cash, '2026-12-05', '取现', 'done', '[]');
insTx.run('expense', 9999, lunch, credit, null, '2026-12-05', '待确认的账', 'pending', '[]');
console.log('✅ 种子与流水写入成功');

/* ---------- 账户余额（含转账、排除 pending） ---------- */
const BALANCE_SQL = `
  a.initial_balance
  + IFNULL((SELECT SUM(t.amount) FROM transactions t
            WHERE t.account_id = a.id AND t.status = 'done' AND t.type = 'income'), 0)
  - IFNULL((SELECT SUM(t.amount) FROM transactions t
            WHERE t.account_id = a.id AND t.status = 'done' AND t.type = 'expense'), 0)
  + IFNULL((SELECT SUM(t.amount) FROM transactions t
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
const accs = db
  .prepare(
    `SELECT a.id, a.name, (${BALANCE_SQL}) AS balance, (${PENDING_SQL}) AS pending
     FROM accounts a ORDER BY a.sort_order`,
  )
  .all();

// 期望：现金 100000 - 3500 + 50000 = 146500；银行卡 500000 + 1200000 - 50000 = 1650000；
// 信用卡 0 - 12000 = -12000；pending 不计入余额
const expect = { 现金: 146500, 银行卡: 1650000, 信用卡: -12000 };
for (const a of accs) {
  const ok = a.balance === expect[a.name];
  console.log(`${ok ? '✅' : '❌'} 账户 ${a.name} 余额=${a.balance} 期望=${expect[a.name]} 待确认=${a.pending}`);
  if (!ok) process.exitCode = 1;
}
const creditPending = accs.find((a) => a.name === '信用卡').pending;
console.log(
  `${creditPending === 9999 ? '✅' : '❌'} 待确认净额=${creditPending} 期望=9999`,
);
if (creditPending !== 9999) process.exitCode = 1;

/* ---------- 期间汇总 ---------- */
const sum = db
  .prepare(
    `SELECT
       IFNULL(SUM(CASE WHEN type = 'income'  THEN amount ELSE 0 END), 0) AS income,
       IFNULL(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expense,
       COUNT(*) AS cnt
     FROM transactions
     WHERE date >= ? AND date <= ? AND status = 'done'
       AND (? IS NULL OR ledger_id = ?)`,
  )
  .get('2026-12-01', '2026-12-31', null, null);
console.log(
  `${sum.income === 1200000 && sum.expense === 15500 && sum.cnt === 4 ? '✅' : '❌'} 汇总 收=${sum.income} 支=${sum.expense} 笔数=${sum.cnt}（期望 1200000/15500/4）`,
);
if (!(sum.income === 1200000 && sum.expense === 15500 && sum.cnt === 4)) process.exitCode = 1;

/* ---------- 分类统计 depth=1 / depth=2 ---------- */
for (const depth of [1, 2]) {
  const groupId = depth === 1 ? 'IFNULL(p.id, c.id)' : 't.category_id';
  const nameExpr = depth === 1 ? `COALESCE(p.name, c.name, '未分类')` : `IFNULL(c.name, '未分类')`;
  const rows = db
    .prepare(
      `SELECT ${groupId} AS category_id, ${nameExpr} AS name,
              SUM(t.amount) AS amount, COUNT(*) AS count
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN categories p ON p.id = c.parent_id
       WHERE t.date >= ? AND t.date <= ? AND t.status = 'done' AND t.type = ?
         AND (? IS NULL OR t.ledger_id = ?)
       GROUP BY ${groupId}
       ORDER BY amount DESC`,
    )
    .all('2026-12-01', '2026-12-31', 'expense', null, null);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const ok = total === 15500 && rows.length === 1;
  console.log(
    `${ok ? '✅' : '❌'} 分类统计 depth=${depth} → ${rows.map((r) => `${r.name}:${r.amount}`).join(', ')} 合计=${total}`,
  );
  if (!ok) process.exitCode = 1;
}

/* ---------- 预算 upsert（表达式唯一索引） ---------- */
const up = db.prepare(
  `INSERT INTO budgets (month, category_id, amount, rollover)
   VALUES (?,?,?,?)
   ON CONFLICT(month, IFNULL(category_id, 0))
   DO UPDATE SET amount = excluded.amount, rollover = excluded.rollover`,
);
up.run('2026-12', null, 500000, 0);
up.run('2026-12', null, 600000, 1); // 应覆盖而非插入
up.run('2026-12', food, 100000, 0);
const bcount = db.prepare('SELECT COUNT(*) AS c FROM budgets WHERE month = ?').get('2026-12').c;
const btotal = db.prepare('SELECT amount, rollover FROM budgets WHERE month=? AND category_id IS NULL').get('2026-12');
console.log(
  `${bcount === 2 && btotal.amount === 600000 && btotal.rollover === 1 ? '✅' : '❌'} 预算 upsert：行数=${bcount} 总预算=${btotal.amount} 结转=${btotal.rollover}（期望 2/600000/1）`,
);
if (!(bcount === 2 && btotal.amount === 600000 && btotal.rollover === 1)) process.exitCode = 1;

/* ---------- 预算已花（含子分类、排除 pending） ---------- */
const spentTotal = db
  .prepare(
    `SELECT IFNULL(SUM(amount), 0) AS s FROM transactions
     WHERE type='expense' AND status='done' AND date >= ? AND date <= ? AND (? IS NULL OR ledger_id = ?)`,
  )
  .get('2026-12-01', '2026-12-31', null, null).s;
const spentCat = db
  .prepare(
    `SELECT IFNULL(SUM(t.amount), 0) AS s
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.type='expense' AND t.status='done' AND t.date >= ? AND t.date <= ?
       AND (t.category_id = ? OR c.parent_id = ?)
       AND (? IS NULL OR t.ledger_id = ?)`,
  )
  .get('2026-12-01', '2026-12-31', food, food, null, null).s;
console.log(
  `${spentTotal === 15500 && spentCat === 15500 ? '✅' : '❌'} 预算已花：总=${spentTotal} 餐饮=${spentCat}（期望 15500/15500）`,
);
if (!(spentTotal === 15500 && spentCat === 15500)) process.exitCode = 1;

/* ---------- 交易筛选：关键词 / 标签 / 账户 / 金额区间 ---------- */
const VIEW_SELECT = `
  SELECT t.*, c.name AS category_name, p.name AS parent_category_name,
         a.name AS account_name, l.name AS ledger_name
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN categories p ON p.id = c.parent_id
  LEFT JOIN accounts  a ON a.id = t.account_id
  LEFT JOIN ledgers   l ON l.id = t.ledger_id
`;
const kw = db
  .prepare(`${VIEW_SELECT} WHERE (t.note LIKE ? OR c.name LIKE ? OR p.name LIKE ? OR t.tags LIKE ?) ORDER BY t.date DESC`)
  .all('%报销%', '%报销%', '%报销%', '%报销%');
console.log(`${kw.length === 1 ? '✅' : '❌'} 关键词/标签筛选命中 ${kw.length} 条（期望 1）`);
if (kw.length !== 1) process.exitCode = 1;

const byAcc = db
  .prepare(`${VIEW_SELECT} WHERE (t.account_id = ? OR t.to_account_id = ?) ORDER BY t.date DESC`)
  .all(bank, bank);
console.log(`${byAcc.length === 2 ? '✅' : '❌'} 账户筛选（银行卡）命中 ${byAcc.length} 条（期望 2：工资+取现）`);
if (byAcc.length !== 2) process.exitCode = 1;

/* ---------- 分类删除级联（ON DELETE CASCADE） ---------- */
db.exec('PRAGMA foreign_keys = ON;');
db.prepare('UPDATE transactions SET category_id = NULL WHERE category_id IN (SELECT id FROM categories WHERE parent_id = ?)').run(food);
db.prepare('DELETE FROM categories WHERE id = ?').run(food);
const left = db.prepare('SELECT COUNT(*) AS c FROM categories WHERE parent_id = ?').get(food).c;
console.log(`${left === 0 ? '✅' : '❌'} 删除一级分类后子分类数=${left}（期望 0，级联生效）`);
if (left !== 0) process.exitCode = 1;

console.log(process.exitCode ? '\n❌ 存在失败项' : '\n🎉 全部 SQL 校验通过');
