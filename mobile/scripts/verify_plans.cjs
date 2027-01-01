// Node 24 · 运行项目实际迁移和仓库，在独立的内存数据库验收。
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');
const db = new DatabaseSync(':memory:');
const params = args => Array.isArray(args[0]) ? args[0] : args;
const adapter = {
  async runAsync(sql, ...args) {
    const result = db.prepare(sql).run(...params(args));
    return { changes: result.changes, lastInsertRowId: result.lastInsertRowid };
  },
  getFirstAsync: async (sql, ...args) => db.prepare(sql).get(...params(args)) ?? null,
  getAllAsync: async (sql, ...args) => db.prepare(sql).all(...params(args)),
  async withTransactionAsync(fn) {
    db.exec('BEGIN');
    try { await fn(); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  },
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
    throw Error('Unexpected dependency ' + id);
  }, exports);
  return exports;
}
db.exec('PRAGMA foreign_keys=ON');
for (const migration of load('db/schema').MIGRATIONS) {
  for (const sql of migration.statements) db.exec(sql);
  if (migration.version === 6) db.exec(`
    INSERT INTO ledgers(name) VALUES ('日常'),('旅行');
    INSERT INTO accounts(name) VALUES('微信');
    INSERT INTO transactions(ledger_id,type,amount,date) VALUES(2,'income',105,'2024-01-01');
  `);
}

async function test() {
  const {savePlan,listPlans,postPlan,deleteEmptyPlan,archivePlan,planStatus,planPeriod,parsePlanMoney} = load('repo/plans');
  const ledger = load('repo/ledgers');
  const accounts = load('repo/accounts');
  const categories = load('repo/categories');
  const one = () => listPlans(1).then(rows => rows[0]);
  const totals = () => db.prepare(`SELECT sum(CASE WHEN type='expense' THEN amount ELSE 0 END) AS spent,
    sum(CASE WHEN type='income' THEN amount ELSE 0 END) AS earned FROM transactions WHERE ledger_id=1`).get();
  const balance = id => db.prepare(`SELECT SUM(CASE WHEN to_account_id=? THEN amount
    WHEN account_id=? AND type='income' THEN amount WHEN account_id=? THEN -amount ELSE 0 END) AS n
    FROM transactions WHERE ledger_id=1`).get(id,id,id).n;
  const base = { kind:'installment', ledger_id:1, title:'手机', amount:10000, fee:101, periods:3,
    cycle:1, start_date:'2024-01-31', account_id:1, category_id:null, lend:0 };
  assert.equal(parsePlanMoney('1.5'),150);
  for (const n of ['1.999','1e2','-1','叁','1x']) assert.throws(()=>parsePlanMoney(n));
  await assert.rejects(savePlan({...base,start_date:'2024-02-31'}));
  await assert.rejects(savePlan({...base,periods:2.5}));
  await assert.rejects(savePlan({...base,periods:0}));
  await savePlan({...base,title:'先用后付',periods:1,fee:0});
  const deferred = await one();
  assert.equal(totals().spent ?? 0,0);
  const due = planStatus(deferred).next;
  assert.equal(due.amount,10000);
  await postPlan(deferred,due.date,due.amount);
  assert.equal(planStatus(await one()).complete,true);
  await assert.rejects(postPlan(deferred,due.date,due.amount));
  assert.equal(totals().spent,10000);
  db.prepare('DELETE FROM transactions WHERE id=?').run((await one()).entries[0].tx_id);
  await deleteEmptyPlan(await one());
  assert.equal(totals().spent ?? 0,0);
  for(let n=1;n<=120;n++) {
    const parts=Array.from({length:n},(_,i)=>planPeriod({...base,periods:n},i+1));
    assert.equal(parts.reduce((a,b)=>a+b.amount,0),10101);
    assert.equal(parts.reduce((a,b)=>a+b.fee,0),101);
  }
  await savePlan(base);
  const first = await one();
  assert.equal((await listPlans(2)).length,0);
  assert.equal(first.entries.length,0);
  await deleteEmptyPlan(first);
  await savePlan(base);
  for (const date of ['2024-01-31','2024-02-29','2024-03-31']) {
    const plan = await one();
    const {next}=planStatus(plan);
    assert.equal(next.date,date);
    await postPlan(plan,date,next.amount);
    await assert.rejects(postPlan(plan,date,next.amount));
  }
  assert.equal(planStatus(await one()).complete,true);
  assert.equal(totals().spent,10101);
  const part = (await one()).entries[1].tx_id;
  assert.throws(()=>db.prepare('UPDATE transactions SET amount=1 WHERE id=?').run(part),/linked_plan_edit/);
  assert.throws(()=>db.prepare('UPDATE transactions SET ledger_id=2 WHERE id=?').run(part),/FOREIGN KEY/);
  db.prepare('DELETE FROM transactions WHERE id=?').run(part);
  const {next}=planStatus(await one());
  assert.equal(next.seq,2);
  await postPlan(await one(),next.date,next.amount);
  assert.equal(totals().spent,10101);
  const sub={...base,kind:'subscription',amount:1990,periods:1,cycle:12,fee:0,start_date:'2024-02-29'};
  await savePlan(sub);
  await postPlan(await one(),sub.start_date,1990);
  assert.equal(planStatus(await one()).next.date,'2025-02-28');
  await savePlan({...sub,amount:990},await one());
  assert.equal(planStatus(await one()).next.amount,990);
  assert.equal(totals().spent,12091);
  await archivePlan(await one());
  const archived=(await listPlans(1)).find(item=>item.kind==='subscription');
  await assert.rejects(postPlan(archived,'2025-02-28',990));
  await archivePlan(archived);
  await postPlan(await one(),'2025-02-28',990);
  const loan={...base,kind:'loan',periods:1,fee:0};
  await savePlan(loan);
  const borrowed=await one();
  const counter=borrowed.other_id;
  assert(!(await accounts.listAccounts()).some(a=>a.id===counter));
  assert((await accounts.listAccounts(true)).some(a=>a.id===counter));
  assert((await accounts.listAccounts(false,borrowed.entries[0].tx_id)).some(a=>a.id===counter));
  assert.throws(()=>db.prepare("INSERT INTO transactions(ledger_id,type,amount,account_id,date) VALUES(1,'expense',4,?,'2024-01-01')").run(counter),/linked_plan_edit/);
  assert.throws(()=>db.prepare("UPDATE transactions SET to_account_id=? WHERE id=1").run(counter),/linked_plan_edit/);
  assert.throws(()=>db.prepare("INSERT INTO entry_templates(ledger_id,type,name,amount,account_id) VALUES(1,'expense','借',4,?)").run(counter),/linked_plan_edit/);
  assert.throws(()=>db.prepare("INSERT INTO recurring_rules(ledger_id,type,amount,freq,start_date,next_date,to_account_id) VALUES(1,'expense',4,'monthly','2024-01-01','2024-01-01',?)").run(counter),/linked_plan_edit/);
  assert.throws(()=>db.prepare("UPDATE transactions SET date='2024-02-02' WHERE id=?").run(borrowed.entries[0].tx_id),/linked_plan_edit/);
  db.prepare("UPDATE transactions SET note='正常改备注' WHERE id=?").run(borrowed.entries[0].tx_id);
  await assert.rejects(accounts.reconcileAccount(counter,99),/借还款/);
  await assert.rejects(savePlan({...base,account_id:borrowed.other_id}));
  assert.equal(balance(1),-13081+10000);
  assert.equal(balance(borrowed.other_id),-10000);
  assert.deepEqual({...totals()},{spent:13081,earned:0});
  await postPlan(borrowed,'2024-02-05',4100,20);
  await assert.rejects(postPlan(await one(),'2024-02-06',5901));
  assert.equal(planStatus(await one()).remaining,5900);
  await postPlan(await one(),'2024-02-06',5900);
  assert.equal(balance(borrowed.other_id),0);
  assert.equal(balance(1),-13101);
  await savePlan({...loan,lend:1});
  const lent=await one();
  assert.equal(balance(lent.other_id),10000);
  await postPlan(lent,'2024-02-03',10000,49);
  assert.equal(balance(lent.other_id),0);
  db.exec(`INSERT INTO transactions(ledger_id,type,amount,to_account_id,date) VALUES(1,'transfer',4,1,'2199-10-09')`);
  await assert.rejects(accounts.reconcileAccount(1,100),/未来流水/);
  assert.equal(db.prepare('SELECT count(*) n FROM account_events').get().n,0);
  db.exec("DELETE FROM transactions WHERE date='2199-10-09'");
  assert.deepEqual({...totals()},{spent:13101,earned:49});
  assert.equal(balance(1),-13052);
  db.prepare('DELETE FROM transactions WHERE id=?').run(lent.entries[0].tx_id);
  assert.equal(planStatus(await one()).openingMissing,true);
  await postPlan(await one(),loan.start_date,10000);
  assert.equal(balance(lent.other_id),0);
  db.exec(`INSERT INTO categories(name,type) VALUES('小吃','expense'),('餐饮','expense');
           INSERT INTO entry_templates(ledger_id,type,amount,name,category_id) VALUES(1,'expense',1200,'煎饼',1);
           UPDATE bill_plans SET category_id=1 WHERE kind='subscription'`);
  const before=db.prepare("SELECT revision FROM bill_plans WHERE kind='subscription'").get().revision;
  await categories.deleteCategory(1,'migrate',2);
  assert.equal(db.prepare('SELECT category_id FROM entry_templates').get().category_id,2);
  assert.deepEqual({...db.prepare("SELECT revision,category_id FROM bill_plans WHERE kind='subscription'").get()}, {revision:before+1,category_id:2});
  await ledger.mergeLedger(1,2);
  assert.equal((await listPlans(2)).length,4);
  assert.equal((await listPlans(2))[0].entries.length,2);
  db.exec("INSERT INTO ledgers(name) VALUES('保留账本')");
  await ledger.deleteLedger(2);
  assert.equal(db.prepare('SELECT count(*) n FROM accounts').get().n,1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  console.log('Plans OK. v6→v7, 120 split schedules including deferred payment, short months, partial repayments, interest, balances, subscriptions, deletion/re-entry, stale taps, ledger merge.');
}
module.exports = { db, load };
if (require.main === module) test().catch(e=>{console.error(e);process.exitCode=1});

