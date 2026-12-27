// node scripts/verify_claims.cjs — actual migrations and TypeScript repositories on SQLite.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

const db = new DatabaseSync(':memory:');
const adapter = {
  runAsync: async (sql, args = []) => { const r = db.prepare(sql).run(...args); return { ...r, lastInsertRowId:r.lastInsertRowid }; },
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
    if (id === '../utils/format') return { todayStr: () => '2026-12-13' };
    throw new Error('Unexpected import ' + id);
  }, exports);
  return exports;
}

async function main() {
  const { MIGRATIONS, SCHEMA_VERSION } = load('db/schema');
  const claims = load('repo/claims');
  const { claimStatus, saveClaim, claimFor, listClaims, cancelClaim, recordReceipt } = claims;
  const { linkIncomes, unlinkIncome } = load('repo/settlements');
  const { periodSummary, getTransaction, changeTxAmount, updateTransaction } = load('repo/transactions');
  const { mergeLedger } = load('repo/ledgers');
  const { getAccount } = load('repo/accounts');
  db.exec('PRAGMA foreign_keys=ON');
  for (const m of MIGRATIONS) {
    for (const sql of m.statements) db.exec(sql);
    db.exec('PRAGMA user_version='+m.version);
    if (m.version === 6) db.exec(`
      INSERT INTO ledgers(name) VALUES ('A'),('B');
      INSERT INTO accounts(name) VALUES ('钱包');
      INSERT INTO categories(type,name) VALUES ('income','报销退款');
      INSERT INTO transactions(type,amount,account_id,ledger_id,date) VALUES
        ('expense',12345,1,1,'2026-12-01'),('income',2300,1,1,'2026-12-10'),
        ('income',1200,1,2,'2026-12-11'),('expense',4300,1,1,'2026-12-12'),
        ('income',1150,1,1,'2026-12-13'),('income',1400,1,1,'2026-12-13');
      INSERT INTO settlement_links(expense_id,income_id,ledger_id) VALUES (4,5,1);
      INSERT INTO latest_imports(ledger_id,source,imported) VALUES (1,'csv',2);
      INSERT INTO import_undo_rows(tx_id,ledger_id) VALUES (1,1),(2,1);
    `);
  }
  assert.equal(SCHEMA_VERSION >= 7, true);
  const legacy = (await listClaims(1))[0];
  assert.equal(claimStatus(legacy),'历史关联');
  assert.equal(legacy.received,1150);
  assert.equal(await claimFor(4),null);
  const e = await getTransaction(1);
  const i = await getTransaction(2);
  const unclaimed = await getTransaction(6);
  const ask = {kind:'reimburse',target:3600,memo:'差旅',submitted:0};
  const range = {start:'2026-01-01',end:'2027-12-31',ledgerId:1};
  const balance = async () => (await getAccount(1)).balance;
  const row = async () => (await listClaims(1)).find(c=>c.id===1);
  const flow = await periodSummary(range);
  const initial = await balance();
  const imported = () => db.prepare('SELECT count(*) AS n FROM import_undo_rows').get().n;
  await assert.rejects(saveClaim(i,ask));
  await assert.rejects(saveClaim(e,{...ask,target:12346}));
  await saveClaim(e,ask);
  assert.equal(imported(),1);
  assert.equal(claimStatus(await row()),'待申请');
  assert.equal((await listClaims(2)).length,0);
  await assert.rejects(saveClaim(e,ask));
  await assert.rejects(linkIncomes(e,[i]));
  await assert.rejects(changeTxAmount(e,3599));
  await assert.rejects(updateTransaction(1,{status:'pending'}));
  const draft = await claimFor(1);
  await saveClaim(e,{...draft,submitted:1},draft.token);
  const pending = await claimFor(1);
  await assert.rejects(cancelClaim(draft));
  assert.equal(claimStatus(await row()),'待回款');
  assert.deepEqual(await periodSummary(range),flow);
  const other = await getTransaction(3);
  await assert.rejects(linkIncomes(e,[other]));
  await assert.rejects(linkIncomes(e,[i,unclaimed]));
  assert.equal((await row()).received,0);
  assert.equal(imported(),1);
  await linkIncomes(e,[i]);
  assert.equal(imported(),0);
  assert.equal(await balance(),initial);
  assert.equal(claimStatus(await row()),'部分到账');
  await assert.rejects(saveClaim(e,{...pending,target:2299},pending.token));
  await assert.rejects(changeTxAmount(i,3601));
  const receipt = {amount:1300,date:'2027-01-01',time:'10:20',accountId:1,note:'尾款'};
  await assert.rejects(recordReceipt(e,pending,2300,{...receipt,amount:1301}));
  await assert.rejects(recordReceipt(e,pending,2300,{...receipt,date:'2026-02-29'}));
  await assert.rejects(recordReceipt(e,pending,2300,{...receipt,accountId:7}));
  await recordReceipt(e,pending,2300,receipt);
  await assert.rejects(recordReceipt(e,pending,2300,receipt));
  assert.equal(claimStatus(await row()),'已收齐');
  assert.equal((await row()).received,3600);
  assert.equal(await balance(),initial+1300);
  assert.equal((await periodSummary(range)).income,flow.income+1300);
  assert.equal((await periodSummary(range)).expense,flow.expense);
  await unlinkIncome(1,7);
  assert.equal((await row()).received,2300);
  assert.equal(await balance(),initial+1300);
  await cancelClaim(pending);
  assert.equal(claimStatus(await row()),'历史关联');
  await saveClaim(e,{...ask,submitted:1,kind:'refund',target:2300});
  assert.equal(claimStatus(await row()),'已收齐');
  await saveClaim(await getTransaction(4),{...ask,submitted:1,kind:'aa',target:3200});
  await mergeLedger(1,2);
  assert.equal((await listClaims(1)).length,0);
  assert.equal((await listClaims(2)).length,2);
  db.exec('DELETE FROM transactions WHERE id=2');
  assert.equal(claimStatus((await listClaims(2)).find(c=>c.id===1)),'待回款');
  db.exec('DELETE FROM transactions WHERE id=4');
  assert.equal(await claimFor(4),null);
  assert.equal((await getTransaction(5)).amount,1150);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  console.log('Claims OK. v6 upgrade, legacy links, drafts, partial reimbursements, refunds, AA, import undo guards, conflicts, cents, balances, cross-month receipts, ledger merge and deletion.');
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>db.close());
