// Synthetic data only. Run real schema migrations and repository statements in memory.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join, posix} = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const ts = require('typescript');
const db = new DatabaseSync(':memory:');
const params = args => Array.isArray(args[0]) ? args[0] : args;
const adapter = {
  runAsync: async (sql,...args) => db.prepare(sql).run(...params(args)),
  getFirstAsync: async (sql,...args) => db.prepare(sql).get(...params(args)) ?? null,
  getAllAsync: async (sql,...args) => db.prepare(sql).all(...params(args)),
  withTransactionAsync: async task => {
    db.exec('BEGIN');
    try { await task(adapter); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  },
};
const cache = new Map([
  ['db',{getDb:async()=>adapter}],
  ['i18n',{t:zh=>zh}],
  ['utils/attachments',{parseAttachments:JSON.parse,deleteAttachmentFiles:files=>assert.deepEqual(files,[])}],
  ['utils/format',{todayStr:()=>'2026-12-31'}],
]);
function load(name) {
  if (cache.has(name)) return cache.get(name);
  const src=readFileSync(join(__dirname,'../src',name+'.ts'),'utf8');
  const {outputText}=ts.transpileModule(src,{
    compilerOptions:{target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS},
  });
  const out={};
  cache.set(name,out);
  new Function('require','exports',outputText)(id=>load(posix.join(posix.dirname(name),id)),out);
  return out;
}

const day=load('repo/day');
const trip=load('day/tripModel');
const splicer=load('day/splice');
const use=load('day/usage');
const book=load('repo/useBook');
const {mergeLedger,deleteLedger}=load('repo/ledgers');
const {MIGRATIONS}=load('db/schema');
const {sampleOutings}=load('day/sample');
const {MAX_CENTS}=load('utils/money');
const today='2026-12-31';
const view=id=>day.readDayWindow(id,'2026-12-01',today);

function trial() {
  const rows=sampleOutings();
  assert.equal(rows.length,40);
  assert.equal(new Set(rows.map(r=>r.date)).size,14);
  const first=rows.slice(0,5);
  const [start,movie,dinner,latte,taxi]=first;
  assert.deepEqual(trip.tally(first),{paid:26050,returned:13100,net:12950,pending:0});
  assert.deepEqual(trip.tally([rows[8]]),{paid:4200,returned:1200,net:3000,pending:1800});
  const chosen=new Set(first.slice(0,4).map(r=>r.id));
  const ids=trip.joinDates(rows,[movie.date],chosen,[movie.date,rows[5].date]);
  assert.equal(ids.length,7);
  assert.equal(trip.tally(rows.filter(r=>ids.includes(r.id))).net,14000);
  const original=trip.freshLayout(movie.id);
  assert.equal(trip.substitute(original,movie.id,0),original);
  const free=trip.substitute(original,taxi.id,0);
  assert.equal(trip.total(first,free),9700);
  assert.equal(trip.total(first,original),12950);
  assert.equal(trip.total(first,trip.substitute(free,taxi.id,null)),12950);
  const spare=trip.spareStops(rows,first,original);
  assert(!spare.some(r=>r.received || r.target || first.includes(r)));
  const metro=trip.quickPick(taxi,spare,3250);
  assert(trip.optionsFor(taxi,spare).includes(metro));
  assert.equal(metro.note,'江边站末班地铁');
  const changed=trip.substitute(original,taxi.id,metro);
  assert.equal(trip.total(first,changed),10100);
  const editing=[original,changed].map(layout=>trip.remember(layout,null));
  const byId=new Map(rows.map(r=>[r.id,r]));
  const rest=first.filter(r=>r!==latte);
  const less={month:'2026-12',span:1,ids:rest.map(r=>r.id)};
  const keep=trip.adaptHistory(editing,less,byId);
  assert.equal(keep.length,2);
  assert(keep[1].locked.has(movie.id));
  assert.equal(trip.total(rest,keep[1]),8800);
  assert.equal(trip.total(rest,keep[0]),11650);
  const both=trip.adaptHistory(editing,{...less,ids:[...less.ids,metro.id]},byId);
  assert.equal(both.length,1);
  assert(!both[0].changes.has(taxi.id));
  assert(!trip.spareStops(rows,first,changed).includes(metro));
  const breakfast=rows.find(r=>r.category==='早餐');
  assert.equal(trip.quickPick(dinner,[breakfast,{...breakfast,categoryId:dinner.categoryId}],4200),undefined);
  assert.equal(trip.quickPick(taxi,[{...metro,time:'08:00'}],3250),undefined);
  assert.equal(trip.suggest(first,spare,original,10000).next,10100);
  assert.equal(trip.suggest(first,spare,original,12950),null);
  assert.equal(trip.suggest(first,spare,{...original,locked:new Set(first.map(r=>r.id))},0),null);
  assert.equal(trip.exactMoney(-29,'¥'),'−¥0.29');
  assert.equal(trip.exactMoney(MAX_CENTS,'$'),'$99,999,999,999.99');
  assert.throws(()=>trip.tally([{...latte,amount:Number.MAX_SAFE_INTEGER},start]),RangeError);
  console.log('PASS outing • settled costs, combining dates, time windows, locks, undo, manual zero, single substitution');
}

function calendar() {
  const from='2026-12-01';
  const empty={days:[],target:8000};
  assert.equal(use.toggleUse(empty,'2026-11-30',from,today),empty);
  assert.equal(use.toggleUse(empty,'2027-01-01',from,today),empty);
  const marked=use.toggleUse(empty,today,from,today);
  assert.deepEqual(use.toggleUse(marked,today,from,today),empty);
  assert.throws(()=>use.readUses(JSON.stringify({days:[today,today],target:null})));
  assert.throws(()=>use.readUses(JSON.stringify({days:['2026-02-29'],target:100})));
  assert.equal(use.jumpMonth('2026-12',1),'2027-01');
  assert.equal(use.calendar('2028-02').filter(Boolean).length,29);
  const four={days:[1,2,3,4].map(n=>'2026-12-0'+n),target:8000};
  assert.deepEqual(use.usageStats(48000,four,from,today),{count:4,average:12000,next:9600,needed:6,remaining:2});
  assert.equal(use.usageStats(1,four,'2026-12-03',today).average,1);
  assert.equal(use.usageStats(48000,four,'2026-12-05',today).average,null);
  assert.equal(use.usageStats(MAX_CENTS,{days:[today],target:1},from,today).next,5000000000000);
  console.log('PASS use days • leap year, undo, bounds, changed purchase date, per-day rounding, exact goal');
}

function spliceTest() {
  const rows=sampleOutings().map((row,i)=>({...row,id:i+1}));
  const lake=splicer.film(rows,'2026-12-20'),city=splicer.film(rows,'2026-12-26');
  assert.equal(splicer.canJoin(city,lake),false);
  assert.equal(splicer.canJoin(lake,city),true);
  assert.deepEqual(splicer.initialCut(city,lake),{reverse:true,at:720});
  assert.equal(splicer.nextCut(lake,city,720,1),801);
  assert.equal(splicer.nextCut(lake,city,720,-1),660);
  const noon=splicer.spliceAt(lake,city,720);
  assert.equal(trip.tally(noon.all).net,21250);
  const dinner=splicer.spliceAt(lake,city,1170);
  assert.equal(dinner.right[0].time,'19:30');
  assert.equal(trip.tally(dinner.all).net,21650);
  const pair=splicer.pickEnd(lake,city,noon.left.at(-1).id,noon.right[0].id,'right',dinner.right[0].id);
  assert.equal(pair.all.length,5);
  assert.equal(pair.adjusted,false);
  assert.equal(splicer.validCut(pair.all,pair.at),true);
  assert.deepEqual(trip.tally(pair.all),{paid:30150,returned:13100,net:17050,pending:0});
  const map=new Map(rows.map(r=>[r.id,r]));
  const pass={ids:pair.all.map(r=>r.id),month:'2026-12',span:1,plan:trip.remember(trip.freshLayout(),null,pair.at)};
  assert.deepEqual(trip.parsePasses(JSON.stringify([pass])),[pass]);
  assert.equal(trip.total(pair.all,trip.resolvePass(pass,map)),17050);
  const shifted={...pass,plan:{...pass.plan,cut:pass.plan.cut+1}};
  assert.equal(trip.passKey(pass),trip.passKey(shifted));
  assert.equal(trip.parsePasses(JSON.stringify([pass,shifted])).length,1);
  const updated=trip.substitute(trip.freshLayout(),city.entries.at(-1).id,rows[7]);
  const recut=trip.adaptHistory([trip.remember(updated,null)],pass,map)[0];
  assert.equal(trip.total(pair.all,recut),14200);
  map.set(dinner.right[0].id,{...dinner.right[0],time:'09:15'});
  assert.equal(trip.resolvePass(pass,map),null);
  assert.throws(()=>trip.parsePasses(JSON.stringify([{...pass,plan:{...pass.plan,cut:1440}}])));
  for(const time of [null,'','25:10','12:90','12:4']) assert.equal(splicer.minuteOf({time}),null);
  const overlap=splicer.film([...rows,{...city.entries[0],id:51,time:'10:00'}],city.date);
  assert.equal(splicer.pickEnd(lake,overlap,lake.entries[2].id,city.entries[0].id,'right',51).adjusted,true);
  assert.equal(splicer.canJoin(splicer.film([{...rows[0],time:'10:00'}],city.date),
    splicer.film([{...lake.entries[0],time:'10:00'}],lake.date)),false);
  console.log('PASS splice • both cut modes, 5-stop share, overlap, tie, missing times and edited sources');
}

async function integration() {
  db.exec('PRAGMA foreign_keys=ON');
  for(const migration of MIGRATIONS) {
    for(const statement of migration.statements) db.exec(statement);
    db.exec('PRAGMA user_version='+migration.version);
  }
  db.exec(`
    INSERT INTO ledgers(name) VALUES ('A'),('B'),('C');
    INSERT INTO accounts(name) VALUES ('Wallet'),('Bank');
    INSERT INTO categories(type,name,parent_id) VALUES
      ('expense','交通',NULL),('expense','公共交通',1),('expense','地铁',2),
      ('expense','打车',1),('expense','购物',NULL);
    INSERT INTO transactions(type,amount,account_id,ledger_id,date,category_id,time,status) VALUES
      ('expense',16800,1,1,'2026-12-26',5,'18:45','done'),
      ('income',6300,1,1,'2026-12-26',NULL,'21:30','done'),
      ('income',2100,1,1,'2027-01-01',NULL,'12:31','done'),
      ('expense',3250,1,1,'2026-12-26',4,'22:20','done'),
      ('expense',400,1,1,'2026-12-24',3,'22:10','done'),
      ('expense',9900,1,1,'2026-12-26',5,'22:25','pending'),
      ('income',500,1,1,'2026-12-26',NULL,'22:30','done'),
      ('expense',1,1,2,'2026-12-26',NULL,'19:30','done'),
      ('expense',1800,1,1,'2026-12-26',NULL,'19:10','done'),
      ('income',500,1,1,'2026-12-27',NULL,'23:02','done'),
      ('expense',7000,1,1,'2026-11-30',5,'07:45','done');
    INSERT INTO transactions(type,amount,account_id,to_account_id,ledger_id,date)
      VALUES ('transfer',10000,1,2,1,'2026-12-26');
    INSERT INTO expense_claims(expense_id,kind,target,submitted) VALUES (1,'aa',12600,1);
    INSERT INTO settlement_links(expense_id,income_id,ledger_id) VALUES (1,2,1),(1,3,1),(9,10,1);
    INSERT INTO wishes(ledger_id,title,expected,tx_id) VALUES (1,'Film camera',18000,1),(2,'Other',1,8);
  `);
  db.exec('PRAGMA query_only=ON');
  const snapshot=await view(1);
  const rows=snapshot.rows, map=new Map(rows.map(r=>[r.id,r]));
  assert.equal(snapshot.overflow,false);
  assert.deepEqual(rows.map(r=>r.id),[1,9,4,5]);
  assert.equal(map.get(5).group,'交通');
  assert.equal(map.get(5).category,'地铁');
  assert.equal(map.get(9).groupId,null);
  assert.equal(map.get(9).received,500);
  assert.deepEqual(trip.tally(rows),{paid:22250,returned:8900,net:13350,pending:4200});
  assert.deepEqual((await view(2)).rows.map(r=>r.id),[8]);
  const purchase=(await book.purchases(1,today))[0];
  assert.equal(purchase.paid,8400);
  assert.equal((await book.purchases(1,'2026-12-25')).length,0);
  assert.equal((await book.purchases(2,today))[0].id,8);
  const layout=trip.substitute(trip.substitute(trip.freshLayout(1),4,map.get(5)),9,0);
  const pass={month:'2026-12',span:1,ids:[1,4,9],plan:trip.remember(layout,9000)};
  const raw=JSON.stringify([pass]);
  assert(!raw.includes('Camera')&&!raw.includes('16800')&&!raw.includes('3250'));
  assert.deepEqual(trip.parsePasses(raw),[pass]);
  assert.equal(trip.total(pass.ids.map(id=>map.get(id)),trip.resolvePass(pass,map)),8800);
  assert.equal(trip.resolvePass(pass,new Map()),null);
  const modified=new Map(map);
  modified.set(5,{...map.get(5),received:100});
  assert.equal(trip.resolvePass(pass,modified),null);
  assert.throws(()=>trip.parsePasses(JSON.stringify([{...pass,ids:[1,1]}])));
  assert.throws(()=>trip.parsePasses(JSON.stringify([{...pass,plan:{...pass.plan,changes:[{from:9,source:1}]}}])));
  assert.throws(()=>trip.parsePasses(JSON.stringify([{...pass,plan:{...pass.plan,changes:[{from:9,price:1.2}]}}])));
  assert.throws(()=>trip.parsePasses(JSON.stringify([{...pass,ids:[-1]}])));
  assert.equal(await day.passCollection(1),'[]');
  db.exec('PRAGMA query_only=OFF');
  console.log('PASS SQLite • real migrations, read-only receipts, later partial AA, legacy links, foreign ledger, transfer/pending, reference restoration');

  const uses={days:['2026-12-26','2026-12-27'],target:4200};
  await assert.rejects(book.updateUses(2,purchase,uses,today));
  await assert.rejects(book.updateUses(1,purchase,{...uses,days:['2026-12-25']},today));
  await assert.rejects(book.updateUses(1,purchase,{...uses,days:['2027-01-01']},today));
  await book.updateUses(1,purchase,uses,today);
  await assert.rejects(book.updateUses(1,purchase,{...uses,days:[]},today));
  const refreshed=(await book.purchases(1,today))[0];
  assert.deepEqual(use.readUses(refreshed.raw),uses);
  assert.equal(use.usageStats(refreshed.paid,uses,refreshed.date,today).remaining,0);
  db.exec("UPDATE transactions SET date='2026-12-27' WHERE id=1");
  await assert.rejects(book.updateUses(1,refreshed,uses,today));
  const revised=(await book.purchases(1,today))[0];
  assert.equal(use.usageStats(revised.paid,use.readUses(revised.raw),revised.date,today).average,8400);
  db.exec("UPDATE transactions SET date='2026-12-26' WHERE id=1");
  await day.savePassCollection(1,'[]',raw);
  await assert.rejects(day.savePassCollection(1,'[]','[]'));
  await day.savePassCollection(2,'[]',JSON.stringify([{month:'2026-12',span:3,ids:[8]},pass]));
  await mergeLedger(1,2);
  assert.equal(await day.passCollection(1),'[]');
  const merged=trip.parsePasses(await day.passCollection(2));
  assert.equal(JSON.parse(await day.passCollection(2)).length,2);
  assert.deepEqual(merged.map(p=>p.ids),[[8],[1,4,9]]);
  assert.deepEqual((await view(2)).rows.map(r=>r.id),[1,9,8,4,5]);
  const after=(await book.purchases(2,today)).find(i=>i.id===1);
  assert.deepEqual(use.readUses(after.raw),uses);
  assert.equal(after.paid,8400);
  await assert.rejects(book.updateUses(1,after,uses,today));
  await deleteLedger(2);
  await assert.rejects(day.savePassCollection(2,'[]',raw));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM settings WHERE key GLOB 'day_uses:*'").get().n,0);
  assert.equal(await day.passCollection(2),'[]');
  assert.equal((await book.purchases(2,today)).length,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  console.log('PASS SQLite • day marks, stale writes, moved purchase, ledger merge, removal, foreign keys');

  db.exec(`INSERT INTO transactions(type,amount,account_id,ledger_id,date) VALUES
      ('expense',1,1,3,'2026-12-25'),('expense',2,1,3,'2026-12-26'),('expense',3,1,3,'2026-12-25');
    INSERT INTO wishes(ledger_id,title,expected,tx_id) SELECT ledger_id,'Gift',amount,id FROM transactions;`);
  const gifts=await book.purchases(3,today);
  for(const item of gifts) await book.updateUses(3,item,uses,today);
  const {deleteTransaction,deleteTransactions}=load('repo/transactions');
  const marks=()=>db.prepare("SELECT COUNT(*) n FROM settings WHERE key GLOB 'day_uses:*'").get().n;
  db.exec('UPDATE wishes SET tx_id=NULL');
  assert.equal(marks(),3);
  await deleteTransaction(gifts[0].id);
  assert.equal(marks(),2);
  await deleteTransactions(gifts.slice(1).map(item=>item.id));
  assert.equal(marks(),0);
  console.log('PASS privacy • use history survives unlinking but is removed with the actual expense or ledger');

  db.exec(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<3001)
    INSERT INTO transactions(type,amount,account_id,ledger_id,date)
    SELECT 'expense',1,1,3,'2026-12-15' FROM n`);
  assert.deepEqual(await view(3),{overflow:true,rows:[]});
  db.exec('DELETE FROM transactions WHERE id=(SELECT MAX(id) FROM transactions)');
  assert.equal((await view(3)).rows.length,3000);
  console.log('PASS read ceiling • all 3,000 or none, no silent truncation');
}

async function main() { trial(); calendar(); spliceTest(); await integration(); }
main().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>db.close());
