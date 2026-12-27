// node scripts/verify_settlements.cjs — actual migrations and TypeScript repositories on SQLite.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

const db = new DatabaseSync(':memory:');
const adapter = {
  runAsync: async (sql, args = []) => db.prepare(sql).run(...args),
  getAllAsync: async (sql, args = []) => db.prepare(sql).all(...args),
  getFirstAsync: async (sql, args = []) => db.prepare(sql).get(...args) ?? null,
  withExclusiveTransactionAsync: async task => {
    db.exec('BEGIN');
    try {
      await task(adapter);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
};
adapter.withTransactionAsync = adapter.withExclusiveTransactionAsync;

function load(name) {
  const src = readFileSync(join(__dirname, '../src', name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(id => {
    if (id === '../db') return { getDb: async () => adapter };
    throw new Error('Unexpected import ' + id);
  }, exports);
  return exports;
}

async function main() {
  const { MIGRATIONS, SCHEMA_VERSION } = load('db/schema');
  const { updateTransaction, periodSummary, getTransaction, recentTemplates } = load('repo/transactions');
  const { mergeLedger } = load('repo/ledgers');
  const { settlementCandidates, settlementItems, settlementTotals, linkIncomes, unlinkIncome } = load('repo/settlements');
  db.exec('PRAGMA foreign_keys = ON');
  for (const m of MIGRATIONS) {
    for (const sql of m.statements) db.exec(sql);
    db.exec('PRAGMA user_version=' + m.version);
    if (m.version === 4) db.exec(`
      INSERT INTO ledgers(name) VALUES ('A'), ('B');
      INSERT INTO transactions(type, amount, date, note, ledger_id, status) VALUES
        ('expense', 16800, '2026-12-25', '圣诞火锅', 1, 'done'),
        ('income', 4200, '2026-12-25', '同学 A', 1, 'done'),
        ('income', 4200, '2026-12-26', '同学 B', 1, 'done'),
        ('income', 4200, '2027-01-01', '同学 C', 1, 'done'),
        ('income', 4200, '2026-12-25', '尚未入账', 1, 'pending'),
        ('income', 4200, '2026-12-25', '其他账本', 2, 'done'),
        ('income', 4201, '2026-12-25', '多一分', 1, 'done'),
        ('expense', 9900, '2026-12-25', '其他支出', 1, 'done'),
        ('transfer', 4200, '2026-12-25', '转账', 1, 'done'),
        ('expense', 9900, '2026-12-25', '待确认支出', 1, 'pending');
      UPDATE transactions SET attachments = '["bill.pdf"]' WHERE id = 1;
    `);
  }
  assert.deepEqual((await recentTemplates(2)).map(row => row.id), [6]);
  assert.ok((await recentTemplates(1)).every(row => row.ledger_id === 1 && row.status === 'done' && row.type !== 'transfer'));
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
  const range = { ledgerId: 1, start: '2026-12-01', end: '2026-12-31' };
  const original = await periodSummary(range);
  const expense = await getTransaction(1);
  const other = await getTransaction(8);
  const candidates = async (max = 16800, search = '', page = 0) => settlementCandidates(1, max, search, page);
  const ids = list => list.map(t => t.id);
  assert.deepEqual(ids((await candidates()).items), [4, 3, 7, 2]);
  const friends = (await candidates(4200, '同学')).items;
  assert.deepEqual(ids(friends), [4, 3, 2]);
  for (const id of [5, 6, 8, 9]) {
    await assert.rejects(linkIncomes(expense, [friends[0], await getTransaction(id)]));
    assert.deepEqual(await settlementItems(expense), [], 'failed batch must roll back');
  }
  await assert.rejects(linkIncomes(await getTransaction(10), friends));
  await assert.rejects(linkIncomes(expense, [friends[0], friends[0]]));
  await assert.rejects(linkIncomes(expense, [{ ...friends[0], amount: 4199 }]));
  await assert.rejects(linkIncomes({ ...expense, amount: 17000 }, friends));
  await assert.rejects(linkIncomes(expense, [...friends, await getTransaction(7)]));
  assert.deepEqual(await settlementItems(expense), []);

  await linkIncomes(expense, friends);
  assert.deepEqual(await periodSummary(range), original, 'cash-flow totals must stay unchanged');
  assert.equal((await getTransaction(1)).attachments, '["bill.pdf"]');
  const totals = async () => settlementTotals((await getTransaction(1)).amount, await settlementItems(expense));
  assert.deepEqual(await totals(), { collected: 12600, personal: 4200 });
  assert.deepEqual(ids(await settlementItems({ id: 3, type: 'income' })), [1]);
  assert.equal((await candidates(4200)).items.length, 0);
  await assert.rejects(linkIncomes(other, [friends[1]]));
  await assert.rejects(updateTransaction(1, { amount: 12599 }), /AA/);
  await assert.rejects(updateTransaction(3, { amount: 8401 }), /AA/);
  await assert.rejects(updateTransaction(2, { status: 'pending' }), /AA/);
  await assert.rejects(updateTransaction(4, { type: 'expense' }), /AA/);
  await assert.rejects(updateTransaction(1, { ledger_id: 2 }), /AA/);
  await assert.rejects(updateTransaction(4, { ledger_id: 2 }), /AA/);
  await updateTransaction(1, { note: '宿舍火锅' });
  await updateTransaction(3, { amount: 8400 });
  assert.deepEqual(await totals(), { collected: 16800, personal: 0 });
  await unlinkIncome(1, 3);
  assert.deepEqual(await totals(), { collected: 8400, personal: 8400 });
  assert.equal((await getTransaction(3)).amount, 8400);
  await linkIncomes(other, [await getTransaction(3)]);
  await unlinkIncome(1, 3);
  assert.deepEqual(ids(await settlementItems(other)), [3], 'stale unlink must not touch new match');
  await mergeLedger(1, 2);
  assert.deepEqual(ids(await settlementItems(expense)), [4, 2]);
  db.exec('DELETE FROM transactions WHERE id = 2');
  assert.deepEqual(await totals(), { collected: 4200, personal: 12600 });
  db.exec('DELETE FROM transactions WHERE id = 1');
  assert.deepEqual(await settlementItems({ id: 4, type: 'income' }), []);
  assert.equal((await getTransaction(4)).amount, 4200);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  console.log('AA OK: v4 upgrade, selection, multi-link, cash flow, receipts, rollback, edit guards, unlink, merge and delete.');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.close());
