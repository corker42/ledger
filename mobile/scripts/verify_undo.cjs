// node scripts/verify_undo.cjs · 固定账目复算，全部在内存中运行。
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

const db = new DatabaseSync(':memory:');
const adapter = {
  runAsync: async (sql, args) => db.prepare(sql).run(...args),
  getFirstAsync: async (sql, args) => db.prepare(sql).get(...args) ?? null,
  getAllAsync: async (sql, args) => db.prepare(sql).all(...args),
};

function load(file) {
  const exports = {};
  const src = readFileSync(join(__dirname, '../src', file + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  new Function('require', 'exports', outputText)(id => {
    if (id === '../db') return { getDb: async () => adapter };
    if (id === '../i18n') return load('i18n');
    if (id === '../utils/format') return load('utils/format');
    if (id === 'date-fns') return require(id);
    throw Error('Unexpected import ' + id);
  }, exports);
  return exports;
}

async function main() {
  const tx = load('repo/transactions');
  const budgets = load('repo/budgets');
  db.exec('PRAGMA foreign_keys = ON');
  for (const m of load('db/schema').MIGRATIONS) for (const statement of m.statements) db.exec(statement);
  db.exec(`
    INSERT INTO ledgers(name) VALUES ('日常'),('旅行');
    INSERT INTO budgets(month,amount) VALUES ('2026-12',10000);
    INSERT INTO transactions(type,amount,date,time,ledger_id,note,status) VALUES
      ('expense',500,'2026-12-12','15:40',1,'饮料','done'),
      ('expense',2000,'2026-12-12','12:30',1,'午餐','done'),
      ('expense',600,'2026-12-12','08:20',1,'地铁','done'),
      ('expense',3000,'2026-12-12','13:20',2,'另一账本','done'),
      ('income',700,'2026-12-12','11:30',1,'回款','done'),
      ('expense',4900,'2026-12-12','10:00',1,'待确认','pending'),
      ('transfer',2300,'2026-12-12','14:00',1,'转账','done');
    UPDATE transactions SET place='杭州', tags='["加餐"]', attachments='["a.jpg"]', import_ref='source:1' WHERE id=1;
  `);
  const range = {ledgerId:1, start:'2026-12-12', end:'2026-12-12'};
  const list = () => tx.listTransactions({ledgerId:1});
  const original = await list();
  const drink = await tx.getTransaction(1);
  async function expectExpense(spent, remaining, income = 700) {
    assert.equal((await tx.dailyStats(range))[0].expense, spent);
    const summary = await tx.periodSummary(range);
    assert.equal(summary.expense, spent);
    assert.equal(summary.income, income);
    assert.equal((await budgets.remainingToSpend('2026-12',1)).remaining, remaining);
    assert.equal((await tx.dailyStats({...range, ledgerId:2}))[0].expense, 3000);
    assert.deepEqual((await list()).map(t => t.id), original.map(t => t.id));
  }

  await expectExpense(3100,6900);
  const edited = await tx.changeTxAmount(drink,850);
  await expectExpense(3450,6550);
  const restored = await tx.changeTxAmount(edited,drink.amount);
  await expectExpense(3100,6900);
  assert.deepEqual({...await tx.getTransaction(1)}, {...drink, updated_at:restored.updated_at});
  await assert.rejects(tx.changeTxAmount(edited,500), tx.AmountConflict);
  await assert.rejects(tx.changeTxAmount(restored,8.5), RangeError);
  const race = await Promise.allSettled([tx.changeTxAmount(restored,900),tx.changeTxAmount(restored,900)]);
  assert.equal(race.filter(r => r.status === 'fulfilled').length,1);
  // Force two edits inside the same clock tick even on a slow runner.
  db.exec("UPDATE transactions SET updated_at='2099-02-03 04:05:06.789' WHERE id=1");
  const current = await tx.getTransaction(1);
  await tx.updateTransaction(1,{note:'新备注'});
  assert.equal((await tx.getTransaction(1)).updated_at,'2099-02-03 04:05:06.790');
  await assert.rejects(tx.changeTxAmount(current,500), tx.AmountConflict);
  const moved = await tx.getTransaction(1);
  await tx.updateTransaction(1,{ledger_id:2});
  await assert.rejects(tx.changeTxAmount(moved,500), tx.AmountConflict);
  assert.equal((await tx.getTransaction(1)).amount,900);
  await tx.updateTransaction(1,{ledger_id:1,amount:500});
  const pending = await tx.changeTxAmount(await tx.getTransaction(6),100);
  const transfer = await tx.changeTxAmount(await tx.getTransaction(7),9999);
  const income = await tx.changeTxAmount(await tx.getTransaction(5),850);
  await expectExpense(3100,6900,850);
  await tx.changeTxAmount(pending,4900);
  await tx.changeTxAmount(transfer,2300);
  await tx.changeTxAmount(income,700);
  await expectExpense(3100,6900);
  const linked = await tx.changeTxAmount(await tx.getTransaction(1),880);
  db.exec('INSERT INTO settlement_links(expense_id,income_id,ledger_id) VALUES(1,5,1)');
  await assert.rejects(tx.changeTxAmount(linked,500), tx.AmountConflict);
  assert.equal((await tx.getTransaction(1)).amount,880);
  const removed = await tx.changeTxAmount(await tx.getTransaction(2),2400);
  db.exec('DELETE FROM transactions WHERE id=2');
  await assert.rejects(tx.changeTxAmount(removed,2000), tx.AmountConflict);
  assert.equal(await tx.getTransaction(2),null);
  console.log('Quick amount undo OK. Expense 31.00 → 34.50 → 31.00, budget 69.00 → 65.50 → 69.00, metadata, order, conflict, AA, double tap, deletion, transfer and pending.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.close());
