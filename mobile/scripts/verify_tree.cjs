// Run with "node scripts/verify_tree.cjs". Real migration SQL and repository functions, isolated in memory.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

const db = new DatabaseSync(':memory:');
const bindings = args => Array.isArray(args[0]) ? args[0] : args;
const adapter = {
  runAsync: async (sql, ...args) => {
    const result = db.prepare(sql).run(...bindings(args));
    return { changes: result.changes, lastInsertRowId: result.lastInsertRowid };
  },
  getFirstAsync: async (sql, ...args) => db.prepare(sql).get(...bindings(args)) ?? null,
  getAllAsync: async (sql, ...args) => db.prepare(sql).all(...bindings(args)),
  async withTransactionAsync(fn) {
    db.exec('BEGIN');
    try {
      await fn();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
};

function load(file, mocks = {}) {
  const exports = {};
  const src = readFileSync(join(__dirname, '../src', file), 'utf8');
  const { outputText } = ts.transpileModule(src, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  });
  new Function('require', 'exports', outputText)(id => {
    if (id in mocks) return mocks[id];
    if (id === '../db') return { getDb: async () => adapter };
    if (id === '../i18n') return load('i18n.ts');
    if (id === '../utils/format') return load('utils/format.ts');
    if (id === 'date-fns') return require(id);
    throw Error('Unexpected import ' + id);
  }, exports);
  return exports;
}

const schema = load('db/schema.ts');
const categories = load('repo/categories.ts');
const tx = load('repo/transactions.ts');
const budgets = load('repo/budgets.ts');
const range = { ledgerId: 1, start: '2025-12-01', end: '2025-12-31', type: 'expense' };
const filter = { ledgerId: 1, startDate: range.start, endDate: range.end, status: 'done', type: 'expense' };
const total = rows => rows.reduce((n, row) => n + row.amount, 0);
const create = (name, parent_id = null, type = 'expense') =>
  categories.createCategory({ name, type, parent_id });

async function migrateTo(version) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (const m of schema.MIGRATIONS.filter(m => m.version > current && m.version <= version)) {
    await adapter.withTransactionAsync(async () => {
      for (const sql of m.statements) db.exec(sql);
      db.exec('PRAGMA user_version = ' + m.version);
    });
  }
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, version);
}

async function upgrade() {
  db.exec('PRAGMA foreign_keys = ON');
  await migrateTo(5);
  db.exec(`
    INSERT INTO ledgers(name) VALUES ('日常'), ('旅行');
    INSERT INTO categories(id,name,type,parent_id,is_system) VALUES
      (1,'餐饮','expense',NULL,1), (2,'水果','expense',1,1),
      (3,'我的餐桌','expense',NULL,0), (4,'水果','expense',3,0);
    INSERT INTO transactions(type,amount,date,ledger_id,category_id,note)
      VALUES ('expense',200,'2025-12-20',1,2,'原来的水果');
  `);
  const before = db.prepare('SELECT * FROM transactions').get();
  await migrateTo(6);
  db.exec(schema.seedFruitSql()); // Re-running the seed must not duplicate existing choices.
  assert.deepEqual(db.prepare('SELECT * FROM transactions').get(), before);
  await migrateTo(schema.SCHEMA_VERSION);
  const roots = await categories.listCategoryTree('expense');
  assert.equal(roots.find(c => c.id === 3).children[0].children.length, 0);
  const fruits = roots.find(c => c.id === 1).children.find(c => c.id === 2).children;
  assert.deepEqual(fruits.map(c => c.name), ['苹果', '香蕉', '橙子', '葡萄', '草莓', '混合水果']);
  return { apple: fruits[0].id, mix: fruits[5].id };
}

async function checkRing(scope, expected) {
  const rows = await tx.categoryStats(scope);
  assert.deepEqual(rows.map(r => [r.category_id, r.amount, r.count, r.has_children]), expected);
  const distinct = new Set();
  for (const r of rows) {
    assert.equal(r.ratio, r.amount / total(rows));
    const details = await tx.categoryDrilldown({ ...scope, categoryId: r.category_id });
    assert.equal(details.length, r.count);
    assert.equal(total(details), r.amount);
    for (const d of details) {
      assert.equal(d.status, 'done');
      assert.equal(d.type, scope.type);
      assert.equal(d.ledger_id, scope.ledgerId);
      assert(!distinct.has(d.id), 'Duplicate across slices: ' + d.id);
      distinct.add(d.id);
    }
  }
}

async function checkBooks({ apple, mix }) {
  const add = (category_id, amount, extra = {}) => tx.createTransaction({
    type: 'expense', ledger_id: 1, date: '2025-12-20', category_id, amount, ...extra,
  });
  await add(1, 100);
  for (const amount of [300, 301, 302, 303]) await add(apple, amount);
  await add(mix, 400);
  await add(null, 800);
  await add(apple, 999, { status: 'pending' });
  await add(apple, 999, { ledger_id: 2 });
  await add(apple, 999, { date: '2026-01-01' });
  await add(null, 5000, { type: 'income' });
  await add(null, 10000, { type: 'transfer' });
  await checkRing(range, [[1, 1906, 7, 1], [null, 800, 1, 0]]);
  await checkRing({ ...range, depth: 2 }, [[2, 1806, 6, 1], [null, 800, 1, 0], [1, 100, 1, 0]]);
  await checkRing({ ...range, depth: 2, parentId: 1 }, [[2, 1806, 6, 1], [1, 100, 1, 0]]);
  await checkRing({ ...range, depth: 3, parentId: 2 }, [[apple, 1206, 4, 0], [mix, 400, 1, 0], [2, 200, 1, 0]]);
  await checkRing({ ...range, type: 'income' }, [[null, 5000, 1, 0]]);
  assert.equal((await tx.periodSummary(range)).expense, 2706);
  const recent = await tx.listTransactions({ ...filter, limit: 6 });
  assert.equal(recent.length, 6);
  assert(total(recent) < 2706);
  const [day] = await tx.dailyStats(range);
  assert.deepEqual([day.date, day.expense, day.income], ['2025-12-20', 2706, 5000]);
  const [all] = await tx.filteredDailyStats({ ...filter, status: 'all' });
  assert.deepEqual([all.count, all.pending, all.expense], [9, 1, 2706]);
  const expected = [[null, 2706], [1, 1906], [2, 1806], [apple, 1206]];
  for (const [id] of expected) await budgets.setBudget('2025-12', id, 10000);
  const views = await budgets.listBudgetViews('2025-12', 1);
  for (const [id, spent] of expected) assert.equal(views.find(v => v.category_id === id).spent, spent);
  for (const [categoryId, keyword, count, sum] of [[1, '餐饮', 7, 1906], [2, '水果', 6, 1806], [apple, '苹果', 4, 1206]]) {
    for (const extra of [{ categoryId }, { keyword }]) {
      const q = { ...filter, ...extra };
      assert.equal(await tx.countTransactions(q), count);
      const rows = await tx.listTransactions(q);
      assert.equal(rows.length, count);
      assert.equal(total(rows), sum);
      assert(rows.every(row => row.root_category_id === 1));
      assert.equal((await tx.filteredDailyStats(q))[0].expense, sum);
    }
    assert.equal(await tx.countTransactions({ ...filter, categoryId, includeChildren: false }), categoryId === apple ? 4 : 1);
  }
}

async function checkManagement() {
  const root = await create('兴趣');
  const sub = await create('摄影', root);
  const leaf = await create('胶卷', sub);
  const income = await create('兼职', null, 'income');
  const rename = (id, parent_id) => categories.updateCategory(id, { parent_id });
  await assert.rejects(create(' 摄影 ', root), /同名/);
  await assert.rejects(create('彩色', leaf), /三级/);
  await assert.rejects(rename(root, leaf), /上级/);
  await assert.rejects(rename(sub, sub), /上级/);
  await assert.rejects(rename(sub, 2), /三级/);
  await assert.rejects(rename(sub, income), /上级/);
  const branch = (await categories.listCategoryTree('expense')).find(c => c.id === root);
  assert.equal(branch.children[0].children[0].id, leaf);
  const add = category_id => tx.createTransaction({
    type: 'expense', ledger_id: 2, date: '2025-11-10', amount: 313, category_id,
  });
  const ids = [await add(root), await add(sub), await add(leaf)];
  assert.equal(await categories.countTransactionsInCategory(root), 3);
  assert.equal(await categories.countTransactionsInCategory(sub), 2);
  db.prepare(`INSERT INTO recurring_rules(type,amount,category_id,ledger_id,freq,start_date,next_date)
    VALUES ('expense',313,?,2,'monthly','2025-11-10','2025-12-10')`).run(leaf);
  const ruleCategory = () => db.prepare('SELECT category_id FROM recurring_rules').get().category_id;
  const assigned = () => Promise.all(ids.map(async id => (await tx.getTransaction(id)).category_id));
  await assert.rejects(categories.deleteCategory(root, 'migrate', leaf));
  await assert.rejects(categories.deleteCategory(root, 'migrate', income));
  assert.deepEqual(await assigned(), [root, sub, leaf]);
  assert.equal(ruleCategory(), leaf);
  const duplicate = await create('胶卷', root);
  await assert.rejects(categories.deleteCategory(sub, 'reparent'), /同名/);
  assert.equal((await categories.getCategory(leaf)).parent_id, sub);
  await categories.deleteCategory(duplicate);
  await categories.deleteCategory(sub, 'reparent');
  assert.equal((await categories.getCategory(leaf)).parent_id, root);
  assert.deepEqual(await assigned(), [root, null, leaf]);
  const target = await create('折旧');
  await categories.deleteCategory(root, 'migrate', target);
  assert.deepEqual(await assigned(), [target, null, target]);
  assert.equal(ruleCategory(), target);
  assert.equal(await categories.getCategory(leaf), null);
  const child = await create('设备', target);
  const original = await add(child);
  await budgets.setBudget('2025-11', child, 1000);
  await categories.deleteCategory(target, 'cascade');
  assert.equal(await categories.getCategory(child), null);
  assert.equal((await tx.getTransaction(original)).category_id, null);
  assert.equal((await tx.getTransaction(original)).amount, 313);
  assert.deepEqual(await assigned(), [null, null, null]);
  assert.equal(ruleCategory(), null);
  assert.equal((await budgets.listBudgets('2025-11')).length, 0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
}

// Exercise the component's real press handler. No claim about Android hit testing or SVG rendering.
function checkAngles() {
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useRef: current => ({ current }),
    useEffect: () => {},
  };
  const { DonutChart } = load('components/charts.tsx', {
    react: { __esModule: true, default: React },
    'react-native': { Pressable: 'button', Animated: { Value: class { interpolate() {} } } },
    'react-native-svg': {}, '../store/AppContext': { usePalette: () => ({}), useApp: () => ({themeId:'qing'}) },
    '../theme/motion': load('theme/motion.ts'),
    '../hooks/useMotion': { useMotion: () => false }, '../theme/tokens': {}, '../utils/format': {},
  });
  for (const values of [[50, 30, 20], [1], [0, 5, 5], [1, 1, 1, 1], [603, 350, 29, 15, 3]]) {
    let hit;
    const tree = DonutChart({
      size: 216, thickness: 30,
      slices: values.map((value, i) => ({ key: String(i), value, color: 'blue' })),
      onSelect: key => { hit = key; }, onBack: () => { hit = 'back'; },
    });
    const press = tree.children.find(x => x?.type === 'button').props.onPress;
    const tap = (locationX, locationY) => {
      hit = null;
      press({ nativeEvent: { locationX, locationY } });
      return hit;
    };
    let sum = 0;
    const ends = values.map(n => sum += n);
    for (let deg = 0.5; deg < 360; deg++) {
      const angle = Math.PI * deg / 180;
      const expected = String(ends.findIndex(end => end > deg / 360 * sum));
      assert.equal(tap(108 + 90 * Math.sin(angle), 108 - 90 * Math.cos(angle)), expected);
    }
    assert.equal(tap(108, 108), 'back');
    assert.equal(tap(0, 0), null);
  }
}

async function main() {
  const fruits = await upgrade();
  await checkBooks(fruits);
  await checkManagement();
  checkAngles();
  console.log('Category tree OK. v5 to v6, guards, migration, reparenting, cascade, budgets, daily totals, search, matching drilldowns and 1800 ring coordinates.');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.close());
