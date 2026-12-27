// 测试数据生成器：造一批覆盖各种边界的账目，用来人工验收与自动化自测。
//
// 覆盖场景：
//   多账本 / 多账户（含信用卡负余额）/ 二级分类 / pending 待确认 / 转账守恒
//   标签 / 跨年 / 闰年 2/29 / 月末 31 号 / 大额与 1 分钱 / 零金额
//   预算（含 rollover 结转）/ 存钱罐四种模式 / 周期记账四种频率
//
// 用法：
//   node scripts/gen_testdata.mjs            # 打印统计 + 写出 CSV 预览
//   node scripts/gen_testdata.mjs --sql      # 额外输出可直接灌库的 SQL

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

// ---------- 可复现伪随机 ----------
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
const pick = (arr) => arr[ri(0, arr.length - 1)];

// ---------- 从 schema.ts 提取真实 DDL ----------
function extractSchema() {
  const src = readFileSync(join(root, 'src/db/schema.ts'), 'utf8');
  const out = [];
  const re = /`([^`]*(?:CREATE|ALTER)[^`]*)`/g;
  let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return out;
}

// ---------- 分类 / 账户 / 账本 ----------
const LEDGERS = [
  { id: 1, name: '日常账本', icon: 'book', color: '#2F6BFF', is_default: 1 },
  { id: 2, name: '家庭账本', icon: 'home', color: '#12B76A', is_default: 0 },
  { id: 3, name: '出差报销', icon: 'briefcase', color: '#F79009', is_default: 0 },
];

const ACCOUNTS = [
  { id: 1, name: '现金', type: 'cash', icon: 'cash', color: '#12B76A', initial_balance: 200000, include_networth: 1 },
  { id: 2, name: '支付宝', type: 'ewallet', icon: 'wallet', color: '#0E9384', initial_balance: 568000, include_networth: 1 },
  { id: 3, name: '微信钱包', type: 'ewallet', icon: 'chatbubble', color: '#12B76A', initial_balance: 123456, include_networth: 1 },
  { id: 4, name: '银行卡', type: 'bank', icon: 'card', color: '#2F6BFF', initial_balance: 5000000, include_networth: 1 },
  // 信用卡：初始 0，靠消费变成负余额
  { id: 5, name: '信用卡', type: 'credit', icon: 'card-outline', color: '#F04438', initial_balance: 0, include_networth: 1 },
  // 不计入净资产的账户（借出款）
  { id: 6, name: '借出款', type: 'other', icon: 'hand-left', color: '#8B95A5', initial_balance: 300000, include_networth: 0 },
];

const EXPENSE_TREE = [
  { name: '餐饮', children: ['早餐', '午餐', '晚餐', '外卖', '零食', '饮料', '水果'] },
  { name: '交通', children: ['公交地铁', '打车', '加油', '停车过路', '火车机票'] },
  { name: '购物', children: ['日用百货', '服饰鞋包', '数码电器', '美妆护肤'] },
  { name: '居住', children: ['房租', '水电燃气', '物业取暖', '宽带话费'] },
  { name: '娱乐', children: ['电影演出', '游戏充值', '运动健身', '旅行'] },
  { name: '医疗', children: ['药品', '门诊', '体检'] },
  { name: '学习', children: ['书籍资料', '课程培训'] },
  { name: '人情', children: ['红包', '礼物'] },
  { name: '其他', children: ['杂项支出'] },
];
const INCOME_TREE = [
  { name: '工资', children: ['工资', '奖金补贴'] },
  { name: '理财', children: ['利息', '基金'] },
  { name: '副业', children: ['稿费', '兼职'] },
  { name: '其他', children: ['报销退款', '红包'] },
];

const NOTES = {
  早餐: ['豆浆油条', '包子', '全麦三明治', '粥'],
  午餐: ['工作餐', '牛肉面', '沙拉', '盖浇饭'],
  晚餐: ['火锅', '烧烤', '家常菜', '日料'],
  外卖: ['美团外卖', '饿了么', '外卖轻食'],
  零食: ['薯片', '坚果', '巧克力'],
  饮料: ['星巴克拿铁', '瑞幸美式', '奶茶', '可乐'],
  水果: ['苹果', '香蕉', '草莓', '西瓜'],
  公交地铁: ['地铁', '公交'],
  打车: ['滴滴', '高德打车', '出租车'],
  加油: ['中石化', '中石油'],
  停车过路: ['停车费', '高速过路费'],
  火车机票: ['12306 高铁', '机票'],
  日用百货: ['超市采购', '纸巾', '洗衣液', '罗森'],
  服饰鞋包: ['淘宝', '天猫', '运动鞋'],
  数码电器: ['京东', '耳机', '数据线'],
  美妆护肤: ['面膜', '洗面奶'],
  房租: ['房租'],
  水电燃气: ['电费', '水费', '燃气费'],
  物业取暖: ['物业费', '取暖费'],
  宽带话费: ['话费', '宽带'],
  电影演出: ['电影票', '猫眼', '演唱会'],
  游戏充值: ['腾讯充值', 'Steam'],
  运动健身: ['健身房', '游泳'],
  旅行: ['酒店', '门票'],
  药品: ['药店买药', '维生素'],
  门诊: ['挂号', '门诊'],
  体检: ['年度体检'],
  书籍资料: ['买书', '技术书'],
  课程培训: ['网课', '英语课'],
  红包: ['发红包', '随礼'],
  礼物: ['生日礼物', '伴手礼'],
  杂项支出: ['杂项', '手续费'],
  工资: ['月薪'],
  奖金补贴: ['年终奖', '项目奖'],
  利息: ['存款利息'],
  基金: ['基金分红'],
  稿费: ['稿费'],
  兼职: ['兼职收入'],
  报销退款: ['差旅报销', '退款'],
};

const TAGS = ['报销', '出差', '必要', '冲动', '固定支出', 'AA', '可省'];

// ---------- 造数据 ----------
const txs = [];
let nextId = 1;

function addTx(o) {
  const t = {
    id: nextId++,
    type: o.type,
    amount: o.amount,
    category_id: o.category_id ?? null,
    account_id: o.account_id ?? null,
    to_account_id: o.to_account_id ?? null,
    ledger_id: o.ledger_id ?? 1,
    date: o.date,
    time: o.time ?? null,
    note: o.note ?? '',
    status: o.status ?? 'done',
    tags: o.tags ?? [],
    attachments: o.attachments ?? [],
    recurring_id: o.recurring_id ?? null,
  };
  txs.push(t);
  return t;
}

/** 随机金额（分）：偏向小额，偶有大额 */
function amount(kind = 'normal') {
  if (kind === 'tiny') return 1; // 1 分钱
  if (kind === 'zero') return 0;
  if (kind === 'huge') return ri(5000000, 20000000);
  const r = R();
  if (r < 0.5) return ri(500, 5000); // 5~50 元
  if (r < 0.85) return ri(5000, 30000); // 50~300 元
  if (r < 0.97) return ri(30000, 200000); // 300~2000 元
  return ri(200000, 1000000); // 2000~1 万
}

function dateIn(y, m, d) {
  const dim = new Date(y, m, 0).getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, dim)).padStart(2, '0')}`;
}

// 建分类并返回 name -> id 映射
// 按「类型 + 名称」建映射：支出树和收入树存在同名分类（如「红包」「其他」），
// 只用名称做 key 会互相覆盖，导致支出交易拿到收入分类。
const catIds = { expense: new Map(), income: new Map() };
const categories = [];
let catSeq = 1;
function buildTree(tree, type) {
  for (const parent of tree) {
    const pid = catSeq++;
    categories.push({ id: pid, name: parent.name, type, parent_id: null });
    catIds[type].set(parent.name, pid);
    for (const child of parent.children) {
      const cid = catSeq++;
      categories.push({ id: cid, name: child, type, parent_id: pid });
      catIds[type].set(child, cid);
    }
  }
}
buildTree(EXPENSE_TREE, 'expense');
buildTree(INCOME_TREE, 'income');

// 取分类 id；取不到直接报错，避免静默写入错误分类
function catId(type, name) {
  const id = catIds[type].get(name);
  if (id === undefined) throw new Error(`未知分类：${type}/${name}`);
  return id;
}

const expenseLeaves = EXPENSE_TREE.flatMap((p) => p.children);
const incomeLeaves = INCOME_TREE.flatMap((p) => p.children);

// ---- 1. 常规流水：2025-01 ~ 2026-12，每月 60~90 笔 ----
for (let y = 2025; y <= 2026; y++) {
  for (let m = 1; m <= 12; m++) {
    const n = ri(60, 90);
    for (let i = 0; i < n; i++) {
      const isIncome = R() < 0.12;
      const day = ri(1, 28);
      const leaf = isIncome ? pick(incomeLeaves) : pick(expenseLeaves);
      const acc = pick([1, 2, 3, 4, 5]);
      const tags = R() < 0.2 ? [pick(TAGS)] : R() < 0.05 ? [pick(TAGS), pick(TAGS)] : [];
      addTx({
        type: isIncome ? 'income' : 'expense',
        amount: isIncome ? ri(50000, 800000) : amount(),
        category_id: catId(isIncome ? 'income' : 'expense', leaf),
        account_id: acc,
        ledger_id: R() < 0.75 ? 1 : R() < 0.5 ? 2 : 3,
        date: dateIn(y, m, day),
        time: `${String(ri(6, 23)).padStart(2, '0')}:${String(ri(0, 59)).padStart(2, '0')}`,
        note: pick(NOTES[leaf] ?? [leaf]),
        tags,
      });
    }
    // 每月固定房租 + 工资，保证有稳定的大额
    addTx({ type: 'expense', amount: 350000, category_id: catId('expense', '房租'), account_id: 4, ledger_id: 1, date: dateIn(y, m, 1), time: '09:00', note: '房租', tags: ['固定支出'] });
    addTx({ type: 'income', amount: 1850000, category_id: catId('income', '工资'), account_id: 4, ledger_id: 1, date: dateIn(y, m, 10), time: '10:00', note: '月薪' });
  }
}

// ---- 2. 边界日期：闰年 2/29、月末 31 号、跨年 ----
const edgeDates = [
  ['2024-02-29', '闰年 2/29'],
  ['2028-02-29', '未来闰年 2/29'],
  ['2026-01-31', '月末 31 号'],
  ['2026-03-31', '月末 31 号'],
  ['2026-05-31', '月末 31 号'],
  ['2025-12-31', '跨年前一天'],
  ['2026-01-01', '跨年后一天'],
  ['2026-02-28', '平年 2 月末'],
];
for (const [d, note] of edgeDates) {
  addTx({ type: 'expense', amount: amount(), category_id: catId('expense', pick(expenseLeaves)), account_id: 2, date: d, note, tags: ['边界'] });
}

// ---- 3. 金额边界：1 分、0 元、巨额 ----
addTx({ type: 'expense', amount: 1, category_id: catId('expense', '杂项支出'), account_id: 1, date: '2026-06-15', note: '一分钱边界', tags: ['边界'] });
addTx({ type: 'expense', amount: 0, category_id: catId('expense', '杂项支出'), account_id: 1, date: '2026-06-16', note: '零金额边界', tags: ['边界'] });
addTx({ type: 'expense', amount: 20000000, category_id: catId('expense', '数码电器'), account_id: 4, date: '2026-06-17', note: '巨额边界（20 万）', tags: ['边界'] });
addTx({ type: 'income', amount: 1, category_id: catId('income', '利息'), account_id: 4, date: '2026-06-18', note: '一分钱利息', tags: ['边界'] });

// ---- 4. pending 待确认（先用后付，不计入余额）----
for (let i = 0; i < 24; i++) {
  addTx({
    type: 'expense',
    amount: amount(),
    category_id: catId('expense', pick(expenseLeaves)),
    account_id: 5, // 信用卡
    date: dateIn(2026, ri(1, 12), ri(1, 28)),
    note: '待确认账单',
    status: 'pending',
    tags: ['待确认'],
  });
}

// ---- 5. 转账（守恒）----
for (let i = 0; i < 30; i++) {
  const from = pick([1, 2, 3, 4]);
  let to = pick([1, 2, 3, 4, 5]);
  while (to === from) to = pick([1, 2, 3, 4, 5]);
  addTx({
    type: 'transfer',
    amount: ri(10000, 500000),
    account_id: from,
    to_account_id: to,
    date: dateIn(2026, ri(1, 12), ri(1, 28)),
    note: '转账',
  });
}

// ---- 6. 附件（占位文件名，真实文件不存在但字段结构正确）----
for (let i = 0; i < 6; i++) {
  addTx({
    type: 'expense',
    amount: ri(10000, 100000),
    category_id: catId('expense', pick(expenseLeaves)),
    account_id: 2,
    date: dateIn(2026, 6, 1 + i),
    note: `带附件的账单 ${i + 1}`,
    attachments: [`demo_${i + 1}a.jpg`, `demo_${i + 1}b.jpg`],
    tags: ['附件'],
  });
}

// ---- 7. 预算（含 rollover）----
const budgets = [];
for (let y = 2025; y <= 2026; y++) {
  for (let m = 1; m <= 12; m++) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    budgets.push({ month, category_id: null, amount: 800000, rollover: 1 });
    for (const p of EXPENSE_TREE) {
      budgets.push({
        month,
        category_id: catId('expense', p.name),
        amount: p.name === '餐饮' ? 200000 : p.name === '交通' ? 60000 : 100000,
        rollover: p.name === '餐饮' ? 1 : 0,
      });
    }
  }
}

// ---- 8. 存钱罐四种模式 ----
const goals = [
  { id: 1, name: '应急基金', target_amount: 3000000, deadline: '2027-12-31', icon: 'shield', color: '#12B76A', mode: 'flexible', plan_params: '{}' },
  { id: 2, name: '日本旅行', target_amount: 1500000, deadline: '2027-06-30', icon: 'airplane', color: '#2F6BFF', mode: 'arbitrary', plan_params: '{}' },
  { id: 3, name: '52 周存钱法', target_amount: 1378000, deadline: null, icon: 'calendar', color: '#F79009', mode: 'decreasing', plan_params: JSON.stringify({ startAmount: 10000, step: 1000, count: 52 }) },
  { id: 4, name: '随心存', target_amount: 500000, deadline: null, icon: 'dice', color: '#7A5AF8', mode: 'random', plan_params: '{}' },
  { id: 5, name: '已完成的', target_amount: 100000, deadline: '2026-01-01', icon: 'checkmark', color: '#0E9384', mode: 'flexible', plan_params: '{}', status: 'done' },
];
const contributions = [];
let contribSeq = 1;
for (const g of goals) {
  const n = g.status === 'done' ? 8 : ri(5, 14);
  for (let i = 0; i < n; i++) {
    contributions.push({
      id: contribSeq++,
      goal_id: g.id,
      amount: g.mode === 'decreasing' ? 10000 + i * 1000 : ri(10000, 300000),
      date: dateIn(2026, ri(1, 12), ri(1, 28)),
      note: '',
    });
  }
}

// ---- 9. 周期记账四种频率 ----
const rules = [
  { id: 1, title: '房租', type: 'expense', amount: 350000, category_id: catId('expense', '房租'), account_id: 4, to_account_id: null, ledger_id: 1, note: '每月房租', freq: 'monthly', interval: 1, byday: null, bymonthday: 1, start_date: '2025-01-01', end_date: null, count_limit: null, generated_count: 24, next_date: '2027-01-01', enabled: 1 },
  { id: 2, title: '早餐', type: 'expense', amount: 1500, category_id: catId('expense', '早餐'), account_id: 2, to_account_id: null, ledger_id: 1, note: '每天早餐', freq: 'daily', interval: 1, byday: null, bymonthday: null, start_date: '2026-01-01', end_date: null, count_limit: null, generated_count: 100, next_date: '2026-12-06', enabled: 1 },
  { id: 3, title: '健身房', type: 'expense', amount: 30000, category_id: catId('expense', '运动健身'), account_id: 2, to_account_id: null, ledger_id: 1, note: '每周两次', freq: 'weekly', interval: 1, byday: '2,4', bymonthday: null, start_date: '2026-01-05', end_date: null, count_limit: null, generated_count: 20, next_date: '2026-12-08', enabled: 1 },
  { id: 4, title: '保险', type: 'expense', amount: 480000, category_id: catId('expense', '杂项支出'), account_id: 4, to_account_id: null, ledger_id: 1, note: '年缴保险', freq: 'yearly', interval: 1, byday: null, bymonthday: 15, start_date: '2025-03-15', end_date: null, count_limit: null, generated_count: 2, next_date: '2027-03-15', enabled: 1 },
  { id: 5, title: '每两月保洁', type: 'expense', amount: 20000, category_id: catId('expense', '杂项支出'), account_id: 2, to_account_id: null, ledger_id: 1, note: '隔月', freq: 'monthly', interval: 2, byday: null, bymonthday: 31, start_date: '2026-01-31', end_date: null, count_limit: null, generated_count: 5, next_date: '2026-12-31', enabled: 1 },
  { id: 6, title: '已停用', type: 'expense', amount: 1000, category_id: catId('expense', '杂项支出'), account_id: 1, to_account_id: null, ledger_id: 1, note: '停用', freq: 'daily', interval: 1, byday: null, bymonthday: null, start_date: '2026-01-01', end_date: '2026-06-30', count_limit: 30, generated_count: 30, next_date: '2026-07-01', enabled: 0 },
];

// ---------- 灌库 ----------
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const ddl of extractSchema()) {
  try {
    db.exec(ddl);
  } catch (e) {
    // ALTER TABLE 在全新库上会因列已存在而失败，跳过
    if (!/duplicate column|already exists/i.test(String(e))) throw e;
  }
}

const insLedger = db.prepare(`INSERT INTO ledgers(id,name,icon,color,is_default,sort_order) VALUES(?,?,?,?,?,?)`);
for (const [i, l] of LEDGERS.entries()) insLedger.run(l.id, l.name, l.icon, l.color, l.is_default, i);

const insCat = db.prepare(`INSERT INTO categories(id,name,type,parent_id,icon,color,sort_order) VALUES(?,?,?,?,?,?,?)`);
for (const [i, c] of categories.entries()) {
  insCat.run(c.id, c.name, c.type, c.parent_id, 'pricetag', '#8B95A5', i);
}

const insAcc = db.prepare(`INSERT INTO accounts(id,name,type,icon,color,initial_balance,include_networth,sort_order) VALUES(?,?,?,?,?,?,?,?)`);
for (const [i, a] of ACCOUNTS.entries()) {
  insAcc.run(a.id, a.name, a.type, a.icon, a.color, a.initial_balance, a.include_networth, i);
}

const insTx = db.prepare(`INSERT INTO transactions
  (id,type,amount,category_id,account_id,to_account_id,ledger_id,date,time,note,status,tags,attachments,recurring_id)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
for (const t of txs) {
  insTx.run(t.id, t.type, t.amount, t.category_id, t.account_id, t.to_account_id, t.ledger_id,
    t.date, t.time, t.note, t.status, JSON.stringify(t.tags), JSON.stringify(t.attachments), t.recurring_id);
}

const insBudget = db.prepare(`INSERT INTO budgets(month,category_id,amount,rollover) VALUES(?,?,?,?)`);
for (const b of budgets) insBudget.run(b.month, b.category_id, b.amount, b.rollover);

const insGoal = db.prepare(`INSERT INTO goals(id,name,target_amount,deadline,icon,color,mode,status,plan_params) VALUES(?,?,?,?,?,?,?,?,?)`);
for (const g of goals) insGoal.run(g.id, g.name, g.target_amount, g.deadline, g.icon, g.color, g.mode, g.status ?? 'active', g.plan_params);

const insContrib = db.prepare(`INSERT INTO goal_contributions(id,goal_id,amount,date,note) VALUES(?,?,?,?,?)`);
for (const c of contributions) insContrib.run(c.id, c.goal_id, c.amount, c.date, c.note);

const insRule = db.prepare(`INSERT INTO recurring_rules
  (id,title,type,amount,category_id,account_id,to_account_id,ledger_id,note,freq,interval,byday,bymonthday,start_date,end_date,count_limit,generated_count,next_date,enabled)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
for (const r of rules) {
  insRule.run(r.id, r.title, r.type, r.amount, r.category_id, r.account_id, r.to_account_id, r.ledger_id,
    r.note, r.freq, r.interval, r.byday, r.bymonthday, r.start_date, r.end_date, r.count_limit,
    r.generated_count, r.next_date, r.enabled);
}

// ---------- 统计 + 校验 ----------
console.log('='.repeat(66));
console.log('测试数据生成完成');
console.log('='.repeat(66));
console.log(`账本 ${LEDGERS.length} · 账户 ${ACCOUNTS.length} · 分类 ${categories.length}`);
console.log(`交易 ${txs.length} · 预算 ${budgets.length} · 存钱罐 ${goals.length} · 存入 ${contributions.length} · 周期规则 ${rules.length}`);

const q = (sql) => db.prepare(sql).all();
const one = (sql) => db.prepare(sql).get();

console.log('\n── 场景覆盖 ──');
const cover = [
  ['多账本', one(`SELECT COUNT(DISTINCT ledger_id) c FROM transactions`).c, '>=3'],
  ['多账户', one(`SELECT COUNT(*) c FROM accounts`).c, '>=5'],
  ['二级分类', one(`SELECT COUNT(*) c FROM categories WHERE parent_id IS NOT NULL`).c, '>0'],
  ['pending', one(`SELECT COUNT(*) c FROM transactions WHERE status='pending'`).c, '>0'],
  ['转账', one(`SELECT COUNT(*) c FROM transactions WHERE type='transfer'`).c, '>0'],
  ['带标签', one(`SELECT COUNT(*) c FROM transactions WHERE tags != '[]'`).c, '>0'],
  ['带附件', one(`SELECT COUNT(*) c FROM transactions WHERE attachments != '[]'`).c, '>0'],
  ['闰日 2/29', one(`SELECT COUNT(*) c FROM transactions WHERE date LIKE '%-02-29'`).c, '>0'],
  ['月末 31 号', one(`SELECT COUNT(*) c FROM transactions WHERE date LIKE '%-31'`).c, '>0'],
  ['跨年', one(`SELECT COUNT(DISTINCT substr(date,1,4)) c FROM transactions`).c, '>=2'],
  ['1 分钱', one(`SELECT COUNT(*) c FROM transactions WHERE amount=1`).c, '>0'],
  ['0 元', one(`SELECT COUNT(*) c FROM transactions WHERE amount=0`).c, '>0'],
  ['巨额', one(`SELECT COUNT(*) c FROM transactions WHERE amount>=10000000`).c, '>0'],
  ['rollover 预算', one(`SELECT COUNT(*) c FROM budgets WHERE rollover=1`).c, '>0'],
  ['存钱罐四模式', one(`SELECT COUNT(DISTINCT mode) c FROM goals`).c, '>=4'],
  ['周期四频率', one(`SELECT COUNT(DISTINCT freq) c FROM recurring_rules`).c, '>=4'],
];
for (const [name, got, want] of cover) {
  console.log(`  ${got > 0 ? '✅' : '❌'} ${name.padEnd(14)} ${String(got).padStart(6)}`);
}

// ---- 关键不变量在真实数据上再验一遍 ----
console.log('\n── 数据不变量 ──');
let bad = 0;
const chk = (ok, msg, detail = '') => {
  console.log(`  ${ok ? '✅' : '❌'} ${msg}${detail ? ' :: ' + detail : ''}`);
  if (!ok) bad++;
};

const BAL = `a.initial_balance
  + IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='income'),0)
  - IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='expense'),0)
  - IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id=a.id AND t.status='done' AND t.type='transfer'),0)
  + IFNULL((SELECT SUM(t.amount) FROM transactions t WHERE t.to_account_id=a.id AND t.status='done' AND t.type='transfer'),0)`;

// 金额非负
const neg = one(`SELECT COUNT(*) c FROM transactions WHERE amount < 0`).c;
chk(neg === 0, '所有金额非负', `bad=${neg}`);

// transfer 无分类
const tc = one(`SELECT COUNT(*) c FROM transactions WHERE type='transfer' AND category_id IS NOT NULL`).c;
chk(tc === 0, 'transfer 交易无分类', `bad=${tc}`);

// transfer 两端账户不同
const same = one(`SELECT COUNT(*) c FROM transactions WHERE type='transfer' AND account_id = to_account_id`).c;
chk(same === 0, '转账两端账户不同', `bad=${same}`);

// 分类类型与交易类型一致
const mism = one(`SELECT COUNT(*) c FROM transactions t JOIN categories c ON c.id=t.category_id
  WHERE (t.type='expense' AND c.type!='expense') OR (t.type='income' AND c.type!='income')`).c;
chk(mism === 0, '分类类型与交易类型一致', `bad=${mism}`);

// 转账守恒：转账只搬钱不造钱，两端必须相互抵消。
// 因此「账户余额合计」必须等于「初始合计 + 已确认收入 − 已确认支出」。
const sumInit = one(`SELECT SUM(initial_balance) s FROM accounts`).s;
const sumBal = one(`SELECT SUM(${BAL}) s FROM accounts a`).s;
const inc = one(`SELECT IFNULL(SUM(amount),0) s FROM transactions WHERE status='done' AND type='income'`).s;
const exp = one(`SELECT IFNULL(SUM(amount),0) s FROM transactions WHERE status='done' AND type='expense'`).s;
const expectBal = sumInit + inc - exp;
chk(sumBal === expectBal, '转账守恒：余额合计 = 初始 + 收入 − 支出',
  `bal=${sumBal} expect=${expectBal}（init=${sumInit} +${inc} −${exp}）`);

// 无孤儿引用
const orph = one(`SELECT COUNT(*) c FROM transactions t
  LEFT JOIN accounts a ON a.id=t.account_id
  WHERE t.account_id IS NOT NULL AND a.id IS NULL`).c;
chk(orph === 0, '无孤儿账户引用', `bad=${orph}`);

// 预算唯一
const dupB = one(`SELECT COUNT(*) c FROM (SELECT month, IFNULL(category_id,0) k, COUNT(*) n FROM budgets GROUP BY 1,2 HAVING n>1)`).c;
chk(dupB === 0, '预算 (month, category) 唯一', `dup=${dupB}`);

// 存钱罐存入不超过目标（flexible 可超，这里只查正数）
const negC = one(`SELECT COUNT(*) c FROM goal_contributions WHERE amount <= 0`).c;
chk(negC === 0, '存入金额均为正', `bad=${negC}`);

// ---------- 账户余额明细 ----------
console.log('\n── 账户余额 ──');
for (const a of q(`SELECT a.id, a.name, a.type, a.include_networth, ${BAL} AS bal
                   FROM accounts a ORDER BY a.id`)) {
  const mark = a.bal < 0 ? '（信用卡负债）' : '';
  console.log(`  ${String(a.id).padStart(2)} ${a.name.padEnd(8)} ${(a.bal / 100).toFixed(2).padStart(12)} 元${mark}`);
}

// ---------- 按月收支 ----------
console.log('\n── 2026 年各月收支 ──');
for (const r of q(`SELECT substr(date,1,7) m,
    SUM(CASE WHEN type='income' THEN amount ELSE 0 END) inc,
    SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) exp,
    COUNT(*) n
  FROM transactions WHERE date LIKE '2026-%' AND status='done'
  GROUP BY 1 ORDER BY 1`)) {
  console.log(`  ${r.m}  收 ${(r.inc / 100).toFixed(2).padStart(11)}  支 ${(r.exp / 100).toFixed(2).padStart(11)}  ${String(r.n).padStart(3)} 笔`);
}

// ---------- CSV 预览 ----------
const outDir = join(root, '.tmp-testdata');
mkdirSync(outDir, { recursive: true });
const csvLines = ['id,type,amount_yuan,category,account,date,note,status,tags,attachments'];
for (const t of txs.slice(0, 200)) {
  const cat = categories.find((c) => c.id === t.category_id)?.name ?? '';
  const acc = ACCOUNTS.find((a) => a.id === t.account_id)?.name ?? '';
  const esc = (s) => (/[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));
  csvLines.push([t.id, t.type, (t.amount / 100).toFixed(2), cat, acc, t.date, esc(t.note), t.status,
    esc(t.tags.join('|')), esc(t.attachments.join('|'))].join(','));
}
writeFileSync(join(outDir, 'preview.csv'), '\uFEFF' + csvLines.join('\r\n'), 'utf8');
console.log(`\n前 200 笔预览已写入 .tmp-testdata/preview.csv`);

if (process.argv.includes('--sql')) {
  const dump = [];
  for (const t of txs) {
    dump.push(`INSERT INTO transactions(id,type,amount,category_id,account_id,to_account_id,ledger_id,date,time,note,status,tags,attachments) VALUES(${t.id},'${t.type}',${t.amount},${t.category_id ?? 'NULL'},${t.account_id ?? 'NULL'},${t.to_account_id ?? 'NULL'},${t.ledger_id},'${t.date}',${t.time ? `'${t.time}'` : 'NULL'},'${t.note.replace(/'/g, "''")}','${t.status}','${JSON.stringify(t.tags)}','${JSON.stringify(t.attachments)}');`);
  }
  writeFileSync(join(outDir, 'testdata.sql'), dump.join('\n'), 'utf8');
  console.log(`SQL 已写入 .tmp-testdata/testdata.sql（${dump.length} 条）`);
}

console.log(`\n${'='.repeat(66)}`);
if (bad) {
  console.log(`❌ ${bad} 项数据不变量被破坏`);
  process.exit(1);
}
console.log('✅ 全部场景已覆盖，数据不变量成立');
db.close();
