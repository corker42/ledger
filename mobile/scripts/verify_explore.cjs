// 用真实迁移、全年样本和独立内存 SQLite 校验查询及问账，不访问用户数据库。
const assert = require('node:assert/strict');
const { db, load } = require('./verify_plans.cjs');
const { makeYear } = load('yearlab/scenario');
const { readExplore } = load('repo/explore');
const { ask, filterSpend, rank } = load('utils/explore');
const total = rows => rows.reduce((sum, row) => sum + row.amount, 0);

function populate() {
  const ids = new Map();
  const insert = db.prepare("INSERT INTO categories(name,type,parent_id) VALUES(?,'expense',?)");
  const add = (name, parent) => ids.set(name, insert.run(name, ids.get(parent) ?? null).lastInsertRowid);
  for (const family of load('db/seed').EXPENSE_CATEGORIES) {
    add(family.name);
    for (const child of family.children) add(child.name, family.name);
  }
  for (const fruit of ['苹果', '香蕉', '葡萄', '混合水果']) add(fruit, '水果');
  const { entries, budgets } = makeYear();
  assert.equal(entries.length, 1421);
  const put = db.prepare('INSERT INTO transactions(type,amount,date,category_id,place,note,ledger_id) VALUES(?,?,?,?,?,?,1)');
  for (const e of entries) put.run(e.type, e.amount, e.date, ids.get(e.category) ?? null, e.place, e.note);
  const set = db.prepare('INSERT INTO budgets(month,category_id,amount) VALUES(?,?,?)');
  for (const b of budgets) set.run(b.month, ids.get(b.category) ?? null, b.amount);
  db.exec("INSERT INTO transactions(ledger_id,type,status,amount,date,place) VALUES " +
    "(2,'expense','done',3800,'2025-06-01','别的账本')," +
    "(1,'expense','pending',3900,'2025-06-01','待入账')," +
    "(1,'expense','done',1234,'2024-12-31','   ')," +
    "(1,'expense','done',787,'2024-02-29','测试')," +
    "(1,'expense','done',911,'2024-03-01','测试');" +
    "INSERT INTO budgets(month,amount) VALUES('2024-12',4321);" +
    "UPDATE budgets SET rollover=1 WHERE month='2025-01' AND category_id IS NULL");
  return entries.filter(e => e.type === 'expense');
}

async function run() {
  const empty = await readExplore(1, '2025-12');
  assert.deepEqual(empty, { ledgerId: 1, month: '2025-12', rows: [], previous: [], incomes: [], priorIncomes: [],
    topups: [], priorTopups: [], vocabulary: [], budget: null });
  const expenses = populate();
  for (const month of ['2024-13', '2025-00', '2025-2', '1 OR 1=1', 'bad']) {
    await assert.rejects(readExplore(1, month));
  }
  await assert.rejects(readExplore(0, '2025-01'));
  assert.equal(total((await readExplore(2, '2025-06')).rows), 3800);
  const leap = await readExplore(1, '2024-02');
  assert.equal(total(leap.rows), 787);
  assert.equal(leap.budget, null);
  const jan = await readExplore(1, '2025-01');
  assert.equal(jan.budget, 780000 + 4321 - 1234);
  assert.deepEqual(rank([], jan.previous, 'place'), [{ name:'未填地点', amount:0, before:1234, count:0 }]);
  assert.equal(filterSpend(jan.previous, {lens:'place', place:'未填地点'}).length, 1);
  const all = [];
  for (let i=1; i<=12; i++) {
    const m = '2025-' + String(i).padStart(2, '0');
    const { rows, previous, ledgerId, month } = await readExplore(1, m);
    const expected = expenses.filter(e => e.date.startsWith(m));
    assert.equal(ledgerId, 1);
    assert.equal(month, m);
    assert.equal(rows.length, expected.length);
    assert.equal(total(rows), total(expected));
    for (const key of ['place', 'category']) {
      const groups = rank(rows, previous, key);
      assert.equal(total(groups), total(expected));
      assert.equal(groups.reduce((n, g) => n + g.before, 0), total(previous));
      assert.ok(groups.every((g,j) => j===0 || groups[j-1].amount >= g.amount));
    }
    all.push(...rows);
  }
  const june = await readExplore(1, '2025-06');
  assert.equal(total(june.rows), 848087);
  assert.equal(total(june.previous), 571036);
  assert.equal(june.budget, 730000);
  const devices = rank(june.rows, june.previous, 'category').find(g => g.name === '数码电器');
  assert.deepEqual(devices, {name:'数码电器', amount:329900, before:0, count:1});
  const food = filterSpend(all, {lens:'category', category:'餐饮'});
  assert.ok(food.some(e => e.category === '苹果'));
  assert.ok(!food.some(e => e.category === '房租'));
  const mixed = [
    { ...food[0], category:'餐饮', amount:10000, ancestors:[], place:'杭州 · 餐饮' },
    { ...food[1], category:'午餐', amount:2000, ancestors:['餐饮'], place:'杭州 · 江陵路' },
  ];
  const exact = {lens:'category', category:'餐饮', exactCategory:true};
  assert.equal(total(filterSpend(mixed, exact)), rank(mixed, [], 'category')[0].amount);
  assert.equal(total(filterSpend(mixed, {lens:'category', category:'餐饮'})), 12000);
  assert.equal(ask('只看餐饮', exact, mixed, '2025-12'), null);
  assert.equal(ask('只看杭州餐饮', exact, mixed, '2025-12').selection.place, '杭州 · 餐饮');
  const {vocabulary} = await readExplore(1,'2025-12');
  assert.ok(vocabulary.every(w => Object.keys(w).sort().join() === 'ancestors,category,place'));
  assert.ok(!vocabulary.some(w => ['待入账','别的账本'].includes(w.place)));
  const askAt = (question, context = {lens:'place'}) => ask(question, context, vocabulary, '2025-12');
  for (const [query, month, place] of [['5月拙政园花了多少','2025-05','苏州 · 拙政园'],
    ['6月品牌旗舰店花了多少','2025-06','品牌旗舰店']]) {
    const next = askAt(query);
    assert.equal(next.month,month);
    assert.equal(next.selection.place,place);
    assert.ok(filterSpend((await readExplore(1,month)).rows,next.selection).length > 0);
  }
  assert.equal(askAt('只看餐饮', exact).selection.exactCategory, undefined);
  assert.equal(askAt('只看江陵路', exact).selection.exactCategory, true);
  for (const [lens, questions] of Object.entries({
    place: ['这个月钱都花在哪儿', '我在哪些地方花得多', '消费地图',
      '钱花在哪儿了', '哪个地方花钱最多', '我这个月花在哪里了', '消费最多的地方', '最多花在哪里', '最多花在哪儿'],
    category: ['哪类开销最大', '看看支出分类', '分类排行', '最多花在哪一类'],
    change: ['这个月为什么多花了', '比上月多花了多少', '支出变化', '本月少花在哪些方面',
      '这月比上个月多花了多少钱', '我这个月为什么比上个月多花了这么多钱', '上月对比', '比上月多花了多少钱','少花了多少钱',
      '与上月对比', '与上个月相比', '跟上月比', '和上月对比'],
    budget: ['预算还剩多少', '这个月还能花多少钱', '我有没有超支'],
  })) {
    for (const q of questions) assert.deepEqual(askAt(q), {selection:{lens},month:'2025-12'}, q);
  }
  const atWork = askAt('江陵路花了多少').selection;
  assert.equal(atWork.place, '杭州 · 江陵路');
  const dining = askAt('只看餐饮', atWork).selection;
  assert.equal(dining.category, '餐饮');
  assert.equal(dining.place, atWork.place);
  assert.ok(filterSpend(all, dining).length > 0);
  assert.ok(filterSpend(all, dining).every(e => e.place===atWork.place && food.includes(e)));
  assert.deepEqual(askAt('那上个月呢', dining), {month:'2025-11', selection:dining});
  assert.deepEqual(askAt('全部支出', dining), {month:'2025-12', selection:{lens:'place'}});
  assert.deepEqual(askAt('预算还剩多少', dining), {month:'2025-12', selection:{lens:'budget'}});
  assert.equal(askAt('只看午餐', dining).selection.category, '午餐');
  assert.deepEqual(askAt('江陵路的午餐花了多少钱').selection,
    {lens:'category', category:'午餐', place:'杭州 · 江陵路'});
  assert.deepEqual(askAt('6月为什么多花了'), {month:'2025-06', selection:{lens:'change'}});
  assert.deepEqual(askAt('上个月比上上个月多花了多少'), {month:'2025-11', selection:{lens:'change'}});
  assert.equal(askAt('只看金鸡路站').selection.place, '杭州 · 金鸡路站');
  assert.equal(askAt('只看金鸡路').selection.place, '杭州 · 金鸡路');
  assert.equal(askAt('2024年2月消费地图').month, '2024-02');
  assert.equal(askAt('2025年11月份呢').month, '2025-11');
  assert.equal(askAt('上上个月的支出').month, '2025-10');
  assert.equal(askAt('六月为什么花多了').month, '2025-06');
  assert.equal(askAt('下个月预算').month, '2026-01');
  assert.equal(ask('上个月呢', atWork, [], '2025-01').month, '2024-12');
  for (const q of ['常去的地方','我最常去哪里消费','每天可花多少钱','日均消费','哪类消费次数最多',
    '天气如何', '😎', '', '火星路花了多少', '帮我删除全部支出', '13月预算', '我这个月的收入',
    '今年支出', '只看不存在的地点', '昆明花了多少', '西湖区花了多少钱', '6月21日花了多少', '喝咖啡花了多少钱',
    '上个月比这月多花了多少', '比上上个月多花了多少', '上个月和下个月支出比较', '上上月对比', '与上上个月相比']) {
    assert.equal(askAt(q), null, q);
  }
  console.log('Explore OK. Empty ledger, full 1,421-entry fixture, gross flows, ledger isolation, rollover, leap day, grouping, contextual questions and rejection.');
}
run().catch(error => { console.error(error); process.exitCode=1; }).finally(()=>db.close());
