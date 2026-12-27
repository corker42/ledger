// node scripts/verify_companion.cjs — independent of device clock, real production migration and SQLite.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const ts = require('typescript');
const db = new DatabaseSync(':memory:');
const adapter = {
  runAsync: async (sql,args=[])=>db.prepare(sql).run(...args),
  getFirstAsync: async (sql,args=[])=>db.prepare(sql).get(...args) ?? null,
};
let settings;
function load(name) {
  const src=readFileSync(join(__dirname,'../src',name+'.ts'),'utf8');
  const out=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  const exports={};
  new Function('require','exports',out.outputText)(id=>{
    if (id==='../db') return { getDb:async()=>adapter };
    if (id==='../utils/format') return {todayStr:()=> '2026-12-13'};
    if (id==='./settings') return settings;
    throw Error('Unexpected import '+id);
  },exports);
  return exports;
}
async function main(){
  settings=load('repo/settings');
  const {MIGRATIONS}=load('db/schema');
  const {MEMENTOS,milestones,readCompanionBook,readMemento,equipMemento}=load('repo/companionBook');
  db.exec('PRAGMA foreign_keys=ON');
  for (const m of MIGRATIONS) for(const sql of m.statements)db.exec(sql);
  db.exec(`
    INSERT INTO ledgers(name) VALUES ('生活'),('旅行');
    INSERT INTO settings(key,value) VALUES ('theme_id','christmas'),('pet_id','moon');
    INSERT INTO categories(name,type) VALUES ('午餐','expense'),('工资','income');
    INSERT INTO transactions(ledger_id,type,amount,status,date,category_id) VALUES
      (1,'expense',222,'done','2026-12-03',1),(1,'income',999,'done','2026-12-03',2),
      (1,'expense',8877,'pending','2026-12-04',1),(1,'expense',1,'done','2027-01-01',1),
      (2,'expense',1,'done','2026-12-04',1);
  `);
  const one=await readCompanionBook(1);
  assert.equal(one.days,1);
  assert.equal(one.categories,2);
  assert.equal(one.first,'2026-12-03');
  assert.equal(one.positiveMonths,1);
  assert.equal(one.unlocked.length,1);
  assert.equal(await readMemento(1),null);
  assert.equal(milestones(0).unlocked.length,0);
  for (const badge of MEMENTOS){
    assert.equal(milestones(badge.days-1).next.id,badge.id);
    assert.equal(milestones(badge.days).stage,badge.stage);
  }
  await assert.rejects(equipMemento(1,'friend'));
  await assert.rejects(equipMemento(1,'bad-id'));
  await assert.rejects(equipMemento(999,'start'));
  await equipMemento(1,'start');
  assert.equal((await readMemento(1)).id,'start');
  assert.equal(await readMemento(2),null);
  db.exec(`
    WITH RECURSIVE days(n) AS (VALUES(0) UNION ALL SELECT n+1 FROM days WHERE n < 363)
    INSERT INTO transactions(type,amount,status,date,ledger_id)
      SELECT 'transfer',1,'done',date('2025-01-01','+'||n||' days'),1 FROM days;
  `);
  const year=await readCompanionBook(1);
  assert.equal(year.days,365);
  assert.equal(year.positiveMonths,1);
  assert.equal(year.unlocked.length,6);
  assert.equal(year.next,undefined);
  await equipMemento(1,'year');
  settings=load('repo/settings');
  assert.equal((await readMemento(1)).id,'year');
  assert.equal((await readCompanionBook(1)).equipped.id,'year');
  db.exec("DELETE FROM transactions WHERE date='2025-01-01'");
  assert.equal(await readMemento(1),null);
  assert.equal((await readCompanionBook(1)).equipped,undefined);
  await equipMemento(1,'lens');
  await equipMemento(1,null);
  assert.equal(await readMemento(1),null);
  assert.equal(await settings.getSetting('theme_id'),'christmas');
  assert.equal(await settings.getSetting('pet_id'),'moon');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  console.log('Companion OK. Distinct posted days, backfill, categories, surplus, all 6 stages, pin/restart/remove, ledger isolation, hidden future and pending dates, untouched pet and theme.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.close());
