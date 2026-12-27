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
  const {enterAmountKey} = load('components/txActionsModel');
  const typeKeys = (...keys) => keys.reduce(enterAmountKey, '');
  assert.equal(typeKeys('3', '8', '.', '5', '0'), '38.50');
  assert.equal(typeKeys('.', '2', '9', '9'), '0.29');
  assert.equal(typeKeys('0', '0', '3', '.', '.', '0', 'del'), '3.');
  assert.equal(typeKeys('del', '6', 'del'), '');
  const repo = load('repo/transactions');
  const budget = load('repo/budgets');
  const accounts = load('repo/accounts');
  db.exec('PRAGMA foreign_keys = ON');
  for (const m of load('db/schema').MIGRATIONS) {
    for (const statement of m.statements) db.exec(statement);
  }
  db.exec("INSERT INTO ledgers(name) VALUES ('日常'), ('他人')");
  db.exec("INSERT INTO categories(name,type) VALUES ('饮品','expense')");
  db.exec("INSERT INTO categories(name,type,parent_id) VALUES ('咖啡','expense',1)");
  db.exec("INSERT INTO budgets(month,amount) VALUES('2025-02', 50000)");
  db.exec('INSERT INTO transactions(type,amount,date,time,ledger_id,category_id,status,note,place,tags,attachments,import_ref) ' +
    "VALUES ('expense',1520,'2025-02-01','10:31:52',1,2,'done','优惠 10%','市民中心','[\"同事\"]','[\"a.pdf\"]','test:7')");
  db.exec("INSERT INTO transactions(type,amount,date,ledger_id,status,note) VALUES " +
    "('expense',990,'2025-02-01',2,'done','咖啡'), ('income',300,'2025-02-01',1,'done','回款')," +
    "('transfer',19900,'2025-02-01',1,'done','转入'), ('expense',705,'2025-02-02',1,'pending','咖啡')");
  const insert = db.prepare("INSERT INTO transactions(type,amount,date,ledger_id,status,note) VALUES ('expense',101,'2025-11-20',1,'done',?)");
  for (let i = 0; i < 560; i++) insert.run('旧账' + i);
  const page = { ledgerId: 1, keyword: '旧账' };
  assert.equal((await repo.listTransactions(page)).length, 500);
  const days = await repo.filteredDailyStats(page);
  assert.equal(days.length, 1);
  assert.equal(days[0].expense, 56560);
  assert.equal(days[0].count, 560);
  const all = [];
  for (let offset = 0; offset < 560; offset += 100) {
    all.push(...await repo.listTransactions({...page, offset, limit: 100}));
  }
  assert.equal(all.length, 560);
  assert.equal(new Set(all.map(row => row.id)).size, 560);
  assert.equal(all.at(-1).note, '旧账0');
  const f = {ledgerId:1, startDate:'2025-02-01', endDate:'2025-02-28'};
  assert.deepEqual((await repo.filteredDailyStats(f)).map(d => [d.date,d.expense,d.income,d.count,d.pending]),
    [['2025-02-01',1520,300,3,0],['2025-02-02',0,0,1,1]]);
  assert.equal((await repo.filteredDailyStats({...f,status:'pending'}))[0].expense,705);
  for (const keyword of ['%', '市民中心', '饮品', '同事', '咖啡']) {
    const query = {...f, status:'done', keyword};
    assert.deepEqual((await repo.listTransactions(query)).map(t => t.id), [1]);
    assert.equal((await repo.filteredDailyStats(query))[0].expense, 1520);
  }
  const tx = await repo.getTransaction(1);
  const before = await budget.remainingToSpend('2025-02',1);
  await repo.updateTransaction(1, { amount: 1825 });
  const result = await repo.getTransaction(1);
  assert.deepEqual({...result}, {...tx, amount:1825, updated_at:result.updated_at});
  assert.equal((await budget.remainingToSpend('2025-02',1)).remaining, before.remaining-305);
  const range = {ledgerId:1, start:f.startDate, end:f.endDate};
  assert.equal((await repo.periodSummary(range)).expense, 1825);
  assert.equal((await repo.categoryStats({...range,type:'expense'}))[0].amount,1825);
  assert.equal((await repo.filteredDailyStats({...f,categoryId:1}))[0].expense,1825);
  const { copyPreset, parseTxAmount, shouldOpenTray, shouldDragTray } = load('components/txActionsModel');
  assert.deepEqual(copyPreset(result), {
    account_id:null, to_account_id:null, ledger_id:1, type:'expense', amount:1825, date:'2025-02-01',
    note:'优惠 10%', parent_id:1, category_id:2, place:'市民中心', pending:false, tags:['同事'],
  });
  assert.equal(copyPreset({...result, type:'transfer', to_account_id:3}).to_account_id, 3);
  assert.equal(copyPreset({...result, status:'pending'}).pending, true);
  db.exec("INSERT INTO accounts(name,initial_balance) VALUES ('工资卡',100000), ('钱包',0)");
  db.exec('UPDATE transactions SET account_id=1 WHERE id IN (1,4,5)');
  db.exec('UPDATE transactions SET to_account_id=2 WHERE id=4');
  const balances = async () => [(await accounts.getAccount(1)).balance,(await accounts.getAccount(2)).balance];
  assert.deepEqual(await balances(),[78275,19900]);
  await repo.updateTransaction(4, {amount:5010});
  await repo.updateTransaction(5, {amount:848});
  assert.deepEqual(await balances(),[93165,5010]);
  assert.equal((await accounts.getAccount(1)).pending,848);
  assert.equal((await repo.periodSummary(range)).expense,1825);
  assert.equal((await budget.remainingToSpend('2025-02',1)).spent,1825);
  assert.equal((await repo.filteredDailyStats({...f, accountId:2}))[0].count,1);
  assert.equal((await repo.filteredDailyStats({...f, minAmount:1825,maxAmount:1825}))[0].count,1);
  assert.equal((await repo.countTransactions({...f,keyword:'%'})),1);
  db.prepare("UPDATE transactions SET tags=? WHERE id IN (2,3,4,5)").run('["同事"]');
  assert.deepEqual(await repo.tagStats({...range,type:'expense'}), [{tag:'同事',amount:1825,count:1}]);
  assert.deepEqual(await repo.tagStats({...range,type:'income'}), [{tag:'同事',amount:300,count:1}]);
  const annual = {ledgerId:1, start:'2025-01-01', end:'2025-12-31', type:'expense'};
  const groups = await repo.categoryStats(annual);
  assert.equal(groups.reduce((n,c)=>n+c.count,0),561);
  assert.equal(groups.reduce((n,c)=>n+c.amount,0),58385);
  const unassigned = {...annual,categoryId:null};
  const first = await repo.categoryDrilldown({...unassigned,limit:50});
  const next = await repo.categoryDrilldown({...unassigned,limit:50,offset:50});
  assert.equal(first.length,50);
  assert.equal(next.length,50);
  assert.equal(new Set([...first,...next].map(t=>t.id)).size,100);
  const last = await repo.categoryDrilldown({...unassigned,limit:50,offset:550});
  assert.equal(last.length,10);
  assert.equal(last.at(-1).note,'旧账0');
  assert.equal(parseTxAmount('0.01'),1);
  assert.equal(parseTxAmount('18.25'),1825);
  assert.equal(parseTxAmount('10.0'),1000);
  assert.equal(parseTxAmount('.5'),50);
  for (const invalid of ['.', '', '1.005', '-5', '12xx', '0', '0.00', '1e4', '9999999999999']) {
    assert.equal(parseTxAmount(invalid),null);
  }
  assert(!shouldDragTray(-3,2,false));
  assert(!shouldDragTray(-18,30,false));
  assert(!shouldDragTray(18,0,false));
  assert(shouldDragTray(-30,5,false));
  assert(shouldDragTray(30,5,true));
  assert(shouldOpenTray(-162,0,false));
  assert(!shouldOpenTray(-40,0,false));
  assert(!shouldOpenTray(125,0,true));
  assert(shouldOpenTray(-52,-0.75,false));
  assert(shouldOpenTray(20,0,true));
  console.log('Swipe model and SQLite OK. Filtered days, pagination past 500, amount edit, original metadata, budget, summary, category, transfer, pending, balances, safe copy and gesture rules.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
