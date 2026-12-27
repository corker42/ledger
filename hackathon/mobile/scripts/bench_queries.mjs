// 查询性能基准：在「重度用户」规模（默认 2 万笔流水）下实测各热点 SQL 耗时。
// 目的：确认瓶颈在渲染还是在数据库，并作为性能回归的量化依据。
//
// 用法：
//   node scripts/bench_queries.mjs            # 2 万笔
//   node scripts/bench_queries.mjs 50000      # 指定笔数

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const N = Number(process.argv[2] ?? 20000);

function extractSchema() {
  const src = readFileSync(join(root, 'src/db/schema.ts'), 'utf8');
  const out = [];
  const re = /`([^`]*(?:CREATE|ALTER)[^`]*)`/g;
  let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return out;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = rng(20261205);
const ri = (lo, hi) => lo + Math.floor(R() * (hi - lo + 1));

const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const ddl of extractSchema()) {
  try {
    db.exec(ddl);
  } catch (e) {
    if (!/duplicate column|already exists/i.test(String(e))) throw e;
  }
}

// 基础数据：1 账本 + 6 账户 + 60 分类
db.exec(`INSERT INTO ledgers(id,name,is_default,sort_order) VALUES(1,'日常',1,0)`);
for (let i = 1; i <= 6; i++) {
  db.prepare(`INSERT INTO accounts(id,name,type,initial_balance,sort_order) VALUES(?,?,?,?,?)`)
    .run(i, `账户${i}`, 'bank', 100000 * i, i);
}
for (let i = 1; i <= 60; i++) {
  // 1~9、46~49 为一级分类，其余为二级分类
  const type = i <= 45 ? 'expense' : 'income';
  const isRoot = i <= 9 || (i >= 46 && i <= 49);
  const parent = i <= 45 ? 1 + ((i - 1) % 9) : 46 + ((i - 46) % 4);
  db.prepare(`INSERT INTO categories(id,name,type,parent_id,sort_order) VALUES(?,?,?,?,?)`)
    .run(i, `分类${i}`, type, isRoot ? null : parent, i);
}

const insTx = db.prepare(`INSERT INTO transactions
  (type,amount,category_id,account_id,to_account_id,ledger_id,date,time,note,status,tags,attachments)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);

db.exec('BEGIN');
for (let i = 0; i < N; i++) {
  const type = R() < 0.12 ? 'income' : R() < 0.03 ? 'transfer' : 'expense';
  const y = 2023 + ri(0, 3);
  const m = ri(1, 12);
  const d = ri(1, 28);
  const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const cat = type === 'income' ? ri(50, 60) : type === 'transfer' ? null : ri(10, 45);
  const acc = ri(1, 6);
  const to = type === 'transfer' ? (acc % 6) + 1 : null;
  insTx.run(
    type,
    ri(100, 500000),
    cat,
    acc,
    to,
    1,
    date,
    `${String(ri(6, 23)).padStart(2, '0')}:${String(ri(0, 59)).padStart(2, '0')}`,
    `备注${i}`,
    R() < 0.02 ? 'pending' : 'done',
    R() < 0.2 ? JSON.stringify(['报销']) : '[]',
    '[]',
  );
}
db.exec('COMMIT');

// 与 src/repo/transactions.ts 保持一致的热点查询
const VIEW_SELECT = `
  SELECT t.*,
         c.name  AS category_name,
         c.icon  AS category_icon,
         c.color AS category_color,
         p.id    AS parent_category_id,
         p.name  AS parent_category_name,
         a.name  AS account_name,
         a.icon  AS account_icon,
         a2.name AS to_account_name,
         l.name  AS ledger_name
  FROM transactions t
  LEFT JOIN categories c  ON c.id  = t.category_id
  LEFT JOIN categories p  ON p.id  = c.parent_id
  LEFT JOIN accounts   a  ON a.id  = t.account_id
  LEFT JOIN accounts   a2 ON a2.id = t.to_account_id
  LEFT JOIN ledgers    l  ON l.id  = t.ledger_id
`;

const BAL = `a.initial_balance
  + IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='income'),0)
  - IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='expense'),0)
  - IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='transfer'),0)
  + IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.to_account_id=a.id AND t.status='done' AND t.type='transfer'),0)`;

const CASES = [
  ['明细列表 500 条（本月）', () =>
    db.prepare(`${VIEW_SELECT} WHERE t.ledger_id = ? AND t.date >= ? AND t.date <= ?
                ORDER BY t.date DESC, t.time DESC, t.id DESC LIMIT 500`).all(1, '2026-01-01', '2026-01-31')],
  ['明细列表 500 条（全部时间）', () =>
    db.prepare(`${VIEW_SELECT} WHERE t.ledger_id = ?
                ORDER BY t.date DESC, t.time DESC, t.id DESC LIMIT 500`).all(1)],
  ['周期汇总', () =>
    db.prepare(`SELECT IFNULL(SUM(CASE WHEN type='income' THEN amount ELSE 0 END),0) income,
                       IFNULL(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0) expense,
                       COUNT(*) cnt
                FROM transactions WHERE date >= ? AND date <= ? AND status='done' AND ledger_id = ?`)
      .get('2026-01-01', '2026-12-31', 1)],
  ['按日统计（一年）', () =>
    db.prepare(`SELECT date,
                       IFNULL(SUM(CASE WHEN type='income' THEN amount ELSE 0 END),0) income,
                       IFNULL(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0) expense
                FROM transactions WHERE date >= ? AND date <= ? AND status='done' AND ledger_id = ?
                GROUP BY date ORDER BY date`).all('2026-01-01', '2026-12-31', 1)],
  ['分类统计（一级）', () =>
    db.prepare(`SELECT IFNULL(p.id,c.id) gid, COALESCE(p.name,c.name,'未分类') name,
                       SUM(t.amount) amount, COUNT(*) count
                FROM transactions t
                LEFT JOIN categories c ON c.id = t.category_id
                LEFT JOIN categories p ON p.id = c.parent_id
                WHERE t.date >= ? AND t.date <= ? AND t.status='done' AND t.type='expense' AND t.ledger_id = ?
                GROUP BY gid ORDER BY amount DESC`).all('2026-01-01', '2026-12-31', 1)],
  ['关键词搜索', () =>
    db.prepare(`${VIEW_SELECT} WHERE t.ledger_id = ? AND (t.note LIKE ? OR c.name LIKE ?)
                ORDER BY t.date DESC, t.id DESC LIMIT 500`).all(1, '%备注1%', '%备注1%')],
  ['账户余额（全部账户）', () =>
    db.prepare(`SELECT a.id, a.name, ${BAL} AS bal FROM accounts a ORDER BY a.sort_order`).all()],
  ['待确认列表', () =>
    db.prepare(`${VIEW_SELECT} WHERE t.status='pending' AND t.ledger_id = ?
                ORDER BY t.date DESC, t.id DESC LIMIT 200`).all(1)],
];

const ROUNDS = 5;
console.log('='.repeat(72));
console.log(`查询基准：${N} 笔交易，每项跑 ${ROUNDS} 轮取中位数`);
console.log('='.repeat(72));

let worst = 0;
for (const [name, fn] of CASES) {
  const times = [];
  let rows = 0;
  for (let i = 0; i < ROUNDS; i++) {
    const t0 = performance.now();
    const r = fn();
    times.push(performance.now() - t0);
    rows = Array.isArray(r) ? r.length : 1;
  }
  times.sort((a, b) => a - b);
  const med = times[Math.floor(ROUNDS / 2)];
  worst = Math.max(worst, med);
  const flag = med > 50 ? '⚠️' : med > 16 ? '·' : '✅';
  console.log(`${flag} ${name.padEnd(26)} ${med.toFixed(2).padStart(8)} ms   返回 ${rows} 行`);
}

// 查询计划检查：确认最热的列表查询确实走索引、没有临时排序
console.log('\n── 列表查询执行计划 ──');
const plan = db.prepare(`EXPLAIN QUERY PLAN ${VIEW_SELECT} WHERE t.ledger_id = ? AND t.date >= ? AND t.date <= ?
                         ORDER BY t.date DESC, t.time DESC, t.id DESC LIMIT 500`).all(1, '2026-01-01', '2026-01-31');
for (const row of plan) console.log('  ' + row.detail);

console.log('\n' + '='.repeat(72));
console.log(`最慢一项：${worst.toFixed(2)} ms`);
console.log(worst < 50
  ? '桌面 SQLite 基准各项中位值低于 50 ms，不包括手机界面渲染。'
  : '结论：存在慢查询，需要加索引或改写 SQL。');

const rows=db.prepare('SELECT date FROM transactions WHERE ledger_id=1 ORDER BY date DESC,time DESC,id DESC LIMIT 500').all();
const firstDays=new Set(rows.map(row=>row.date).slice());
const days=new Set([...firstDays].slice(0,6));
const old=rows.filter(row=>days.has(row.date)).length;
console.log('模拟首批加载行数，按六天为 '+old+' 行，按行加载为 '+Math.min(rows.length,12)+' 行。');
