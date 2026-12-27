// node scripts/verify_year.cjs [--export new-file.json]。只使用进程内存中的 SQLite。
const assert = require('node:assert/strict');
const { readFileSync, writeFileSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

const sql = new DatabaseSync(':memory:');
const bindings = args => Array.isArray(args[0]) ? args[0] : args;
const adapter = {
  execAsync: async statement => sql.exec(statement),
  runAsync: async (statement, ...args) => {
    const { changes, lastInsertRowid } = sql.prepare(statement).run(...bindings(args));
    return { changes, lastInsertRowId: lastInsertRowid };
  },
  getFirstAsync: async (statement, ...args) => sql.prepare(statement).get(...bindings(args)) ?? null,
  getAllAsync: async (statement, ...args) => sql.prepare(statement).all(...bindings(args)),
  withExclusiveTransactionAsync: async task => {
    sql.exec('BEGIN');
    try {
      await task(adapter);
      sql.exec('COMMIT');
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  },
};
adapter.withTransactionAsync = adapter.withExclusiveTransactionAsync;

const modules = new Map();
function load(file) {
  const path = require.resolve(file + '.ts');
  if (modules.has(path)) return modules.get(path);
  const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const output = {};
  modules.set(path, output);
  new Function('require', 'exports', outputText)(id => {
    if (id === 'expo-sqlite') return { openDatabaseAsync: async () => adapter };
    if (id === '../db') return load(resolve(dirname(path), '../db/index'));
    if (id.startsWith('.')) return load(resolve(dirname(path), id));
    if (id === 'date-fns') return require(id);
    throw new Error('Unexpected module ' + id);
  }, output);
  return output;
}

const src = name => load(join(__dirname, '../src', name));
const one = (statement, ...params) => sql.prepare(statement).get(...params);
const all = (statement, ...params) => sql.prepare(statement).all(...params);
const count = table => one('SELECT COUNT(*) AS n FROM ' + table).n;

const expected = [
  // 笔数、流入、流出、月预算、转存。金额单位为分。
  [127, 1275150, 674881, 780000, 180000],
  [110, 912700, 473073, 570000, 240000],
  [121, 919600, 543965, 600000, 260000],
  [125, 1040700, 640840, 590000, 250000],
  [122, 919600, 571036, 790000, 150000],
  [108, 923500, 848087, 730000, 120000],
  [118, 1077600, 491871, 610000, 300000],
  [121, 988550, 647140, 650000, 240000],
  [123, 1151500, 547625, 620000, 260000],
  [106, 989600, 603295, 740000, 190000],
  [113, 1000500, 638285, 680000, 210000],
  [127, 1708700, 508499, 720000, 360000],
];

async function run() {
  await src('db/index').getDb();
  assert.equal(one('PRAGMA user_version').user_version, src('db/schema').SCHEMA_VERSION);
  const { readYear, changeYear } = src('yearlab/repo');
  const { periodSummary, listTransactions, countTransactions, categoryStats, dailyStats,
    createTransaction, updateTransaction, getTransaction } = src('repo/transactions');
  const { settlementItems, settlementTotals, linkIncomes, unlinkIncome } = src('repo/settlements');
  const { listAccounts, netWorth } = src('repo/accounts');
  const { listBudgetViews, setBudget } = src('repo/budgets');
  const { listGoalViews, addContribution } = src('repo/goals');
  const base = one('SELECT id FROM ledgers WHERE is_default=1').id;
  const originalAccounts = await listAccounts(true);
  const originalSettings = all('SELECT * FROM settings ORDER BY key');
  assert.equal(await readYear(), null);
  const generate = { kind: 'generate' };
  const ledgerId = await changeYear(generate);
  const first = await readYear();
  assert.notEqual(ledgerId, base);
  assert.equal(first.ledger, ledgerId);
  assert.equal(await changeYear(generate), ledgerId);
  assert.deepEqual(await readYear(), first);
  const year = { start: '2025-01-01', end: '2025-12-31', ledgerId };
  const summary = await periodSummary(year);
  assert.deepEqual(summary, { income: 12907700, expense: 7188597, net: 5719103, txCount: 1421 });
  assert.equal(first.returned, 324100);
  assert.equal(first.earned - first.returned, 12583600);
  assert.equal(first.paid - first.returned, 6864497);
  assert.equal(first.count, 1421);
  assert.equal(await countTransactions({ ledgerId: base }), 0);
  assert.equal((await netWorth()).total, summary.net);
  const months = [];
  for (const [i, [txCount, income, expense, budget, deposit]] of expected.entries()) {
    const month = '2025-' + String(i + 1).padStart(2, '0');
    const span = { ledgerId, start: month + '-01', end: src('utils/format').monthEnd(month) };
    const sums = await periodSummary(span);
    assert.deepEqual(sums, { income, expense, net: income - expense, txCount });
    const daily = await dailyStats(span);
    assert.equal(daily.reduce((s, row) => s + row.expense, 0), expense);
    assert.equal(daily.reduce((s, row) => s + row.income, 0), income);
    const slices = await categoryStats({ ...span, type: 'expense' });
    assert.ok(slices.length >= 5);
    assert.equal(slices.reduce((sum, row) => sum + row.amount, 0), expense);
    const views = await listBudgetViews(month, ledgerId);
    assert.equal(views.length, 3);
    for (const b of views) {
      const spent = b.category_id == null ? expense : slices.find(c => c.category_id === b.category_id).amount;
      assert.equal(b.spent, spent);
      if (b.category_id == null) assert.equal(b.available, budget);
    }
    assert.equal(one('SELECT amount FROM goal_contributions WHERE date=?', month + '-15').amount, deposit);
    months.push({ month, ...sums, budget, deposit });
  }
  const accounts = await listAccounts(true);
  const goals = await listGoalViews();
  assert.equal(goals[0].saved, 2760000);
  assert.equal(goals[0].count, 12);
  assert.equal(accounts.find(a => a.name === '小禾的应急金').balance, goals[0].saved);
  assert.equal(await countTransactions({ ledgerId, type: 'transfer', tag: '存钱计划' }), 12);
  const paged = [];
  for (let offset = 0; offset < first.count; offset += 100) {
    paged.push(...await listTransactions({ ledgerId, limit: 100, offset }));
  }
  assert.equal(new Set(paged.map(t => t.id)).size, first.count);
  assert.equal(paged[0].note, '跨年夜的两杯热可可');
  assert.equal(paged[0].amount, 3600);
  const balances = new Map(accounts.map(a => [a.id, a.initial_balance]));
  for (const t of [...paged].reverse()) {
    assert.ok(t.amount > 0 && Number.isInteger(t.amount));
    assert.match(t.time, /^([01]\d|2[0-3]):[0-5]\d$/);
    assert.ok(t.place && t.note && t.account_name);
    assert.equal(t.type === 'transfer', !t.category_name);
    balances.set(t.account_id, balances.get(t.account_id) + (t.type === 'income' ? t.amount : -t.amount));
    if (t.type === 'transfer') {
      assert.ok(t.to_account_id && t.to_account_id !== t.account_id);
      balances.set(t.to_account_id, balances.get(t.to_account_id) + t.amount);
    }
    assert.ok([...balances.values()].every(amount => amount >= 0), t.date + ' ' + t.note);
  }
  for (const a of accounts) assert.equal(a.balance, balances.get(a.id));
  const coats = await listTransactions({ ledgerId, keyword: '风衣' });
  assert.equal(coats.length, 2);
  assert.equal(coats[0].amount, 36900);
  assert.equal(coats[1].amount, 36900);
  assert.equal((await settlementItems(coats[0]))[0].id, coats[1].id);
  const headphones = (await listTransactions({ ledgerId, keyword: '耳机', type: 'expense' }))[0];
  assert.equal(settlementTotals(headphones.amount, await settlementItems(headphones)).personal, 82900);
  const meals = await listTransactions({ ledgerId, type: 'expense', tag: 'AA 聚餐' });
  assert.equal(meals.length, 12);
  for (const meal of meals) {
    const returns = await settlementItems(meal);
    assert.equal(returns.length, 3);
    assert.equal(settlementTotals(meal.amount, returns).personal * 4, meal.amount);
  }
  const snapshot = () => all(`SELECT t.date,t.time,t.type,t.amount,t.tags,t.note,t.place,c.name AS category,
    a.name AS account,b.name AS recipient FROM transactions t LEFT JOIN categories c ON t.category_id=c.id
    JOIN accounts a ON a.id=t.account_id LEFT JOIN accounts b ON t.to_account_id=b.id ORDER BY t.date,t.time,t.id`);
  const before = snapshot();
  const linked = all(`SELECT i.date,i.note,i.amount,e.note AS purchase,e.amount AS paid
    FROM settlement_links s JOIN transactions i ON i.id=s.income_id JOIN transactions e ON e.id=s.expense_id
    ORDER BY i.date,i.time,i.id`);
  assert.equal(linked.length, 38);
  const reset = { kind: 'reset', token: first.token };
  sql.exec("CREATE TRIGGER interrupt BEFORE INSERT ON transactions WHEN NEW.date='2025-06-18' BEGIN SELECT RAISE(ABORT,'cut'); END");
  await assert.rejects(changeYear(reset), /cut/);
  sql.exec('DROP TRIGGER interrupt');
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(await readYear(), first);
  await updateTransaction(paged[0].id, { amount: 2130 });
  assert.equal((await periodSummary(year)).expense, summary.expense - 1470);
  assert.equal((await readYear()).paid, summary.expense - 1470);
  const nextLedger = await changeYear(reset);
  assert.deepEqual(snapshot(), before);
  await assert.rejects(changeYear(reset), /变化/);
  assert.deepEqual(await periodSummary({ ...year, ledgerId: nextLedger }), summary);
  await changeYear({ kind: 'clear', token: (await readYear()).token });
  assert.equal(await readYear(), null);
  assert.deepEqual(await listAccounts(true), originalAccounts);
  for (const table of ['transactions', 'budgets', 'settlement_links', 'goals', 'goal_contributions']) {
    assert.equal(count(table), 0);
  }
  assert.equal(count('ledgers'), 1);
  assert.deepEqual(all('SELECT * FROM settings ORDER BY key'), originalSettings);

  // 体验账本、普通账本、体验账户、预算和目标都有人手动添加的记录。
  await setBudget('2025-12', null, 888800);
  const kept = await createTransaction({ ledger_id: base, type: 'expense', amount: 3210, date: '2025-12-31', note: '手记午饭' });
  const occupied = await changeYear(generate);
  const owned = await readYear();
  const manual = await createTransaction({ ledger_id: occupied, type: 'income', amount: 250,
    date: '2025-12-31', account_id: (await listAccounts()).find(a => a.name === '小禾的工资卡').id, note: '找零' });
  const manualBefore = await getTransaction(manual);
  const expense = (await listTransactions({ ledgerId: occupied, type: 'expense', limit: 1 }))[0];
  await linkIncomes(expense, [manualBefore]);
  const clear = { kind: 'clear', token: owned.token };
  await assert.rejects(changeYear(clear), /回款关联/);
  await unlinkIncome(expense.id, manual);
  const relation = one('SELECT expense_id, income_id FROM settlement_links LIMIT 1');
  const mark = one('SELECT import_ref FROM transactions WHERE id=?', relation.expense_id).import_ref;
  const updateMark = sql.prepare('UPDATE transactions SET import_ref=? WHERE id=?');
  const refund = one('SELECT SUM(amount) AS n FROM transactions WHERE id IN (SELECT income_id FROM settlement_links WHERE expense_id=?)', relation.expense_id).n;
  updateMark.run(null, relation.expense_id);
  assert.equal((await readYear()).returned, owned.returned - refund);
  await assert.rejects(changeYear(clear), /回款关联/);
  updateMark.run(mark, relation.expense_id);
  assert.deepEqual(await readYear(), owned);
  await updateTransaction(expense.id, { attachments: ['proof.jpg'] });
  await assert.rejects(changeYear(clear), /凭证/);
  await updateTransaction(expense.id, { attachments: [] });
  await setBudget('2025-03', null, 555500);
  await addContribution((await listGoalViews())[0].id, 799, '2025-01-01', '手动存入');
  await changeYear({ kind: 'reset', token: owned.token });
  await changeYear({ kind: 'clear', token: (await readYear()).token });
  assert.equal(count('transactions'), 2);
  assert.equal((await getTransaction(kept)).note, '手记午饭');
  assert.deepEqual(await getTransaction(manual), manualBefore);
  assert.equal((await listGoalViews())[0].saved, 799);
  assert.deepEqual(all('SELECT amount FROM budgets ORDER BY month').map(b => b.amount), [555500, 888800]);
  assert.equal(count('settlement_links'), 0);
  assert.deepEqual(all('SELECT * FROM settings ORDER BY key'), originalSettings);
  assert.deepEqual(all('PRAGMA foreign_key_check'), []);
  assert.equal(one('PRAGMA integrity_check').integrity_check, 'ok');

  if (process.argv[2] === '--export' && process.argv[3]) {
    const data = { unit: '分', summary, months, linked, transactions: before };
    writeFileSync(process.argv[3], JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  }
  console.table(months);
  console.log('YEAR PASS', JSON.stringify({ ...summary, returned: first.returned, linked: linked.length, saved: goals[0].saved }));
  console.log('Verified seed, monthly budgets, categories, gross and net flows, account balances, AA, refunds, search, paging, reset, rollback, preservation of manual records and clean clear.');
}

run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => sql.close());
