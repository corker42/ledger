// node scripts/verify_portfolio.cjs — 真正执行迁移、账户及估值仓库，只使用内存数据库。
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const args = params => Array.isArray(params[0]) ? params[0] : params;
const adapter = {
  runAsync: async (sql,...params) => {
    const result = db.prepare(sql).run(...args(params));
    return {changes:result.changes,lastInsertRowId:result.lastInsertRowid};
  },
  getFirstAsync: async (sql,...params) => db.prepare(sql).get(...args(params)) ?? null,
  getAllAsync: async (sql,...params) => db.prepare(sql).all(...args(params)),
  withExclusiveTransactionAsync: async fn => {
    db.exec('BEGIN');
    try { await fn(adapter); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  },
};

function load(file) {
  const exports = {};
  const source = readFileSync(join(__dirname,'../src',file+'.ts'),'utf8');
  const {outputText} = ts.transpileModule(source,{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  });
  new Function('require','exports',outputText)(id => {
    if (id === '../db') return {getDb:async ()=>adapter};
    if (id === '../i18n') return load('i18n');
    if (id === '../utils/format') return load('utils/format');
    if (id === 'date-fns') return require(id);
    throw Error('Unexpected import '+id);
  },exports);
  return exports;
}

async function main() {
  const {MIGRATIONS} = load('db/schema');
  const account = load('repo/accounts');
  const p = load('repo/portfolio');
  const {todayStr} = load('utils/format');
  const day = todayStr();
  const currentMonth = day.slice(0,7);
  const row = sql => db.prepare(sql).get();
  const apply = m => m.statements.forEach(sql=>db.exec(sql));
  MIGRATIONS.filter(m=>m.version<7).forEach(apply);
  db.exec(`INSERT INTO ledgers(name) VALUES('日常'),('工作');
    INSERT INTO accounts(name,type,initial_balance) VALUES('现金','cash',200000),('投资','investment',50000),('信用卡','credit',-28000);
    INSERT INTO transactions(ledger_id,account_id,to_account_id,date,type,status,amount) VALUES
      (1,1,2,'2023-02-04','transfer','done',10000),
      (2,1,NULL,'2023-02-06','expense','done',1750),
      (1,1,NULL,'2023-02-07','expense','pending',350),
      (2,3,NULL,'2023-02-12','income','done',3000)`);
  MIGRATIONS.filter(m=>m.version>=7).forEach(apply);
  const total = async ()=>(await account.netWorth()).total;
  const bal = async id=>(await account.getAccount(id)).balance;
  const daily = async id=>(await p.assetHistory(currentMonth,id)).at(-1).balance;
  const original = await total();
  assert.equal(original,223250);
  assert.equal(await daily(null),original);
  assert.equal(await daily(3),-25000);
  const hist = await p.assetHistory('2023-02');
  assert.equal(hist[3].balance,222000);
  assert.equal(hist[6].balance,220250);
  assert.equal(hist[27].balance,original);
  assert.equal((await account.getAccount(1)).pending,350);
  const event = await account.reconcileAccount(3,-33555);
  assert.equal(await account.reconcileAccount(3,-33555),null);
  assert.equal(await daily(3),-33555);
  assert.equal(await bal(3),-33555);
  assert.equal((await account.accountEvents(3))[0].delta,-8555);
  await account.undoReconciliation(3,event);
  await assert.rejects(()=>account.undoReconciliation(3,event));
  assert.equal(await total(),original);
  assert.equal(p.numberUnits('0.29'),29);
  assert.equal(p.quoteValue(p.numberUnits('100.5',4),'1.0100'),10151);
  assert.equal(p.decimalInput(120400,4),'12.04');
  for (const amount of ['','5abc','-1','1.999','1000000000000000']) assert.throws(()=>p.numberUnits(amount));
  const entry = {kind:'fund',name:'测试基金',units:1000000,cost:58000,market:60000};
  await p.saveHolding(entry,2,true);
  assert.equal(await total(),original);
  assert.equal(await bal(2),60000);
  const first = (await p.listHoldings())[0];
  await p.saveHolding({...entry,market:62555},2,true,first);
  await assert.rejects(()=>p.saveHolding({...entry,market:62555},2,true,first));
  assert.equal(await bal(2),62555);
  assert.equal(await total(),original+2555);
  assert.equal(await daily(null),original+2555);
  await assert.rejects(()=>p.saveHolding(entry,2,false));
  assert.equal(await bal(2),62555);
  await assert.rejects(()=>account.updateAccount(2,{type:'cash'}));
  await assert.rejects(()=>account.deleteAccount(2));
  assert.equal(row('SELECT to_account_id AS a FROM transactions WHERE id=1').a,2);
  const next = (await p.listHoldings())[0];
  await p.archiveHolding(next);
  assert.equal(await bal(2),62555);
  await p.removeHolding((await p.listHoldings())[0]);
  assert.equal(await total(),original);
  await p.saveHolding({...entry,kind:'stock'},null,true);
  assert.equal(await total(),original+60000);
  const stock = (await p.listHoldings())[0];
  await account.updateAccount(stock.account_id,{include_networth:0});
  assert.equal(await daily(null),original);
  await account.reconcileAccount(stock.account_id,65000);
  await assert.rejects(()=>p.removeHolding(stock));
  assert.equal(row('SELECT count(*) AS n FROM transactions').n,4);
  db.exec(`INSERT INTO bill_plans(ledger_id,kind,title,amount,periods,cycle,start_date,account_id,other_id)
    VALUES(1,'loan','借还',5000,1,1,'2023-02-10',1,3)`);
  await assert.rejects(()=>account.reconcileAccount(3,2000));
  await assert.rejects(()=>account.updateAccount(3,{initial_balance:0}));
  await assert.rejects(()=>account.deleteAccount(1));
  assert.equal(await bal(3),-25000);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  console.log('Portfolio OK. v6 migration, signed balance history, transfers, pending, stock/fund valuation, stale edits, reconciliation undo, debt locks and no phantom income.');
}
main().catch(err=>{console.error(err);process.exitCode=1;});
