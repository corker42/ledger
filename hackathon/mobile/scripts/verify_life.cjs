// Cross-feature checks on a real in-memory v7 database.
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

// Run the real restore checks and migrations, mocking only the native copy boundary.
let restoredLock;
const sqliteApi = {
  openDatabaseAsync: async () => adapter,
  deserializeDatabaseAsync: async () => {
    const restored = new DatabaseSync(':memory:');
    restored.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)");
    restored.prepare("INSERT INTO settings VALUES ('biometric',?)").run(one("SELECT value FROM settings WHERE key='biometric'")?.value==='1'?'0':'1');
    return { ...adapter, restored,
      runAsync: async (statement, ...args) => restored.prepare(statement).run(...bindings(args)),
      closeAsync: async () => restored.close() };
  },
  backupDatabaseAsync: async ({sourceDatabase, destDatabase}) => {
    assert.equal(destDatabase, adapter);
    restoredLock = sourceDatabase.restored.prepare("SELECT value FROM settings WHERE key='biometric'").get().value;
  },
};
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
    if (id === '../utils/attachments') return { parseAttachments:JSON.parse, deleteAttachmentFiles:n=>assert.deepEqual(n,[]) };
    if (id === 'expo-sqlite') return sqliteApi;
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

(async()=>{
  const db=await src('db/index').getDb();
  const wishes=src('repo/wishes'), memories=src('repo/memories');
  const {draftFromText,guessCategory}=src('utils/quickDraft');
  const {updateTransaction,deleteTransaction}=src('repo/transactions');
  const {mergeLedger}=src('repo/ledgers');
  const ledger=one("SELECT id FROM ledgers").id;
  const category=one("SELECT id FROM categories WHERE type='expense' AND name='午餐'").id;
  const date='2025-12-12';
  const tx={date,type:'expense',amount:66500,note:'耳机',place:'杭州 · 书店',category_id:category,status:'done',ledger_id:ledger};
  await wishes.saveWish(ledger,'耳机',67500);
  const w=(await wishes.listWishes(ledger))[0];
  await wishes.fundWish(w,'red');
  await assert.rejects(wishes.fundWish(w,'red'));
  assert.equal(count('goals'),1);
  await wishes.finishWish(w.id,tx);
  await assert.rejects(wishes.finishWish(w.id,tx));
  assert.equal(count('transactions'),1);
  const linked=(await wishes.listWishes(ledger))[0];
  assert.equal(linked.paid,66500);
  const other=sql.prepare("INSERT INTO ledgers(name,icon,color) VALUES('副本','book','red')").run().lastInsertRowid;
  assert.equal((await wishes.listWishes(other)).length,0);
  await wishes.saveWish(other,'相机',450000);
  const extra=(await wishes.listWishes(other))[0];
  await assert.rejects(wishes.finishWish(extra.id,tx));
  assert.equal(count('transactions'),1);
  await wishes.unlinkPurchase(linked);
  await assert.rejects(wishes.linkPurchase(extra,linked.tx_id));
  await wishes.linkPurchase(w,linked.tx_id);
  await updateTransaction(linked.tx_id,{amount:65500});
  const year=await memories.readYearbook(ledger,'2025');
  assert.deepEqual([year.monthly[0].amount,year.places[0].days,year.summary.days,year.summary.amount],[65500,1,1,65500]);
  assert.equal((await memories.readMemories(ledger,'2025',{place:tx.place},10))[0].amount,65500);
  assert.equal((await memories.readMemories(other,'2025',{place:tx.place},10)).length,0);
  sql.exec("INSERT INTO annual_limits VALUES("+ledger+",'2025',6000),("+other+",'2025',1000)");
  await mergeLedger(ledger,other);
  assert.equal(one('SELECT amount FROM annual_limits').amount,7000);
  assert.equal(one("SELECT tx_id FROM wishes WHERE id=?",w.id).tx_id,linked.tx_id);
  await deleteTransaction(linked.tx_id);
  assert.equal(one("SELECT tx_id FROM wishes WHERE id=?",w.id).tx_id,null);
  assert.equal(all("PRAGMA foreign_key_check").length,0);
  const d=draftFromText("昨天午餐花了32.58元",'2025-03-01');
  assert.equal(d.amount,3258);
  assert.equal(d.when.date,'2025-02-28');
  assert.equal(guessCategory(d.merchant,[{name:'午餐'}]).name,'午餐');
  assert.equal(draftFromText("商户名称：校园咖啡店\n实付金额：18.50").amount,1850);
  const receipt = draftFromText("付款成功\n商戶名称:校园咖啡店\n实付金额:18.50\n支付时间:2026-12-12 12:36\n商品说明:拿铁咖啡");
  assert.equal(receipt.amount,1850);
  assert.equal(receipt.merchant,"校园咖啡店");
  assert.deepEqual(receipt.when,{date:'2026-12-12',time:'12:36'});
  assert.equal(draftFromText("商品说明:拿铁\n商户名称:校园咖啡店").merchant,"校园咖啡店");
  assert.equal(draftFromText("商品说明:拿铁").merchant,"拿铁");
  assert.equal(draftFromText("订单号 9988776655").amount,null);
  for (const input of ['地铁2号线','买了3个苹果','昨天12点午餐','咖啡2杯','发票38671']) {
    assert.equal(draftFromText(input).amount,null,input);
  }
  assert.equal(draftFromText("午餐30晚餐50").amount,null);
  const header = Buffer.alloc(100);
  header.write('SQLite format 3');
  for (const [device,expected] of [['1','1'],['true','1'],['0','0'],[null,'0']]) {
    sql.exec("DELETE FROM settings WHERE key='biometric'");
    if (device !== null) sql.prepare("INSERT INTO settings VALUES('biometric',?)").run(device);
    restoredLock = undefined;
    await src('db/index').restoreDb(header);
    assert.equal(restoredLock,expected);
  }
  console.log('PASS device lock preserved on restore (mock native copy).');
  console.log('PASS wishes: linked purchase, de-duplication, goal rollback, ledger switch/merge, deletion, annual amounts, place drilldown, parsing and category suggestions.');
})().catch(e=>{console.error(e);process.exitCode=1;});
