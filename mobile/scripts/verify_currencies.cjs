// Exercise the real startup path over four SQLite databases. Only native handles and the app reload are mocked.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const ts=require('typescript');
const stores=new Map();
const bindings=args=>Array.isArray(args[0])?args[0]:args;
function create(){
  const raw=new DatabaseSync(':memory:');
  const db={
    raw,execAsync:async sql=>raw.exec(sql),
    getFirstAsync:async(sql,...args)=>raw.prepare(sql).get(...bindings(args))??null,
    getAllAsync:async(sql,...args)=>raw.prepare(sql).all(...bindings(args)),
    runAsync:async(sql,...args)=>{
      const r=raw.prepare(sql).run(...bindings(args));return {...r,lastInsertRowId:r.lastInsertRowid};
    },
    withTransactionAsync:async fn=>{
      raw.exec('BEGIN');
      try{await fn(db);raw.exec('COMMIT');}catch(e){raw.exec('ROLLBACK');throw e;}
    },
    closeAsync:async()=>{},
  };
  db.withExclusiveTransactionAsync=db.withTransactionAsync;
  return db;
}
let copy,commits=0;
const sqlite={
  openDatabaseAsync:async file=>{
    if(!stores.has(file))stores.set(file,create());
    return stores.get(file);
  },
  deserializeDatabaseAsync:async()=>copy,
  backupDatabaseAsync:async({sourceDatabase,destDatabase})=>{
    assert.equal(sourceDatabase,copy);
    assert.notEqual(destDatabase,copy);
    commits++;
  }
};
async function boot(code){
  const cache=new Map();
  function load(name){
    if(cache.has(name))return cache.get(name);
    const source=readFileSync(path.join(__dirname,'../src',name+'.ts'),'utf8');
    const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
    const out={};cache.set(name,out);
    new Function('require','exports',outputText)(id=>{
      if(id==='expo-sqlite')return sqlite;
      if(id==='../db')return load('db/index');
      if(id.startsWith('.'))return load(path.posix.join(path.posix.dirname(name),id));
      if(id==='date-fns')return require(id);
      throw Error('Unexpected dependency '+id);
    },out);
    return out;
  }
  const api=load('db/index'),settings=load('repo/settings'),i18n=load('i18n');
  const db=await api.getDb();
  assert.equal(api.activeCurrency(),code);
  i18n.setDisplayCurrency(api.activeCurrency());
  await settings.loadSettings();
  assert.equal(await settings.getSetting('currency'),code);
  const symbol={CNY:'¥',USD:'$',EUR:'€',GBP:'£'}[code];
  assert.equal(load('utils/format').formatMoney(1250,{symbol:true}),symbol+'12.50');
  return {load,db,api,settings,i18n};
}

async function assertEmptyBook({db,api}){
  const currency=api.activeCurrency();
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) n FROM ledgers')).n,1,currency);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) n FROM accounts WHERE initial_balance<>0')).n,0,currency);
  for (const table of ['transactions','budgets','goals','recurring_rules','entry_templates','bill_plans',
    'holdings','account_events','expense_claims','annual_limits','wishes']) {
    assert.equal((await db.getFirstAsync('SELECT COUNT(*) n FROM '+table)).n,0,currency+' '+table);
  }
}

async function main(){
  const original=await boot('CNY');
  await assertEmptyBook(original);
  const {api,db,settings}=original;
  assert.equal(stores.size,1);
  assert.equal(db,stores.get('taizhang.db'));
  assert.equal(await settings.getSetting('language'),'');
  for(const [key,value] of [['language','zh'],['biometric','1'],['hide_amount','1']])await settings.setSetting(key,value);
  const input={date:'2025-12-30',ledger_id:1,type:'expense',amount:2345};
  await original.load('repo/transactions').createTransaction(input);
  await db.runAsync("INSERT INTO budgets(month,amount) VALUES('2025-12',50000)");
  await assert.rejects(api.stageCurrency('BAD'));
  await api.stageCurrency('USD');
  assert.equal(await api.getDb(),db,'No live connection may jump to another database during reload');
  const usd=await boot('USD');
  await assertEmptyBook(usd);
  assert.notEqual(usd.db,db);
  assert.equal(usd.settings.lockEnabled(),true);
  assert.equal(await usd.settings.getSetting('language'),'zh');
  assert.equal(await usd.settings.getSetting('hide_amount'),'1');
  const fx={currency:'CNY',rate:'7.20',amount:7200,inverse:true};
  const id=await usd.load('repo/transactions').createTransaction({...input,amount:1000,fx_json:JSON.stringify(fx)});
  const entry=await usd.load('repo/transactions').getTransaction(id);
  assert.deepEqual(usd.load('utils/exchange').readFx(entry.fx_json,entry.amount,'USD'),fx);
  assert.equal(usd.load('utils/exchange').readFx(entry.fx_json,entry.amount,'CNY'),null);
  const rates=usd.load('repo/rates');
  assert.equal(await rates.recentRate(1,'2025-12-29','CNY','USD'),null);
  assert.equal(await rates.recentRate(2,'2025-12-31','CNY','USD'),null);
  assert.deepEqual((await rates.recentRate(1,'2025-12-30','CNY','USD')).fx,fx);
  const csv=usd.load('utils/exportBook').csvBook([entry],'USD');
  assert(csv.includes('金额(USD)')&&csv.includes('USD → CNY')&&csv.includes('72.00')&&csv.includes('10.00'));
  await usd.settings.setSetting('language','en');
  await usd.settings.setSetting('hide_amount','0');
  await usd.api.stageCurrency('EUR');
  const eur=await boot('EUR');
  await assertEmptyBook(eur);
  assert.equal(eur.settings.lockEnabled(),true);
  assert.equal(await eur.settings.getSetting('language'),'en');
  assert.equal(await eur.settings.getSetting('hide_amount'),'0');
  await eur.api.stageCurrency('GBP');
  const gbp=await boot('GBP');
  await assertEmptyBook(gbp);
  assert.equal(gbp.settings.lockEnabled(),true);
  assert.equal(stores.size,4);
  await gbp.api.stageCurrency('CNY');
  const again=await boot('CNY');
  assert.equal(again.db,db);
  assert.equal((await again.db.getFirstAsync('SELECT COUNT(*) n,SUM(amount) amount FROM transactions')).amount,2345);
  assert.equal((await again.db.getFirstAsync('SELECT COUNT(*) n FROM transactions')).n,1);
  assert.equal((await again.db.getFirstAsync('SELECT amount FROM budgets')).amount,50000);
  assert.equal(again.settings.lockEnabled(),true);
  copy=create();
  for(const migration of again.load('db/schema').MIGRATIONS){
    for(const sql of migration.statements)copy.raw.exec(sql);
    copy.raw.exec('PRAGMA user_version='+migration.version);
  }
  const bytes=new Uint8Array(128);bytes.set(Buffer.from('SQLite format 3'));
  copy.raw.exec("INSERT INTO settings VALUES ('currency','USD'),('biometric','0'),('profile_currency','GBP')");
  await assert.rejects(again.api.restoreDb(bytes),/币种/);
  assert.equal(commits,0);
  copy.raw.exec("UPDATE settings SET value='CNY' WHERE key='currency'");
  await again.api.restoreDb(bytes);
  assert.equal(commits,1);
  assert.equal((await copy.getFirstAsync("SELECT value FROM settings WHERE key='biometric'")).value,'1');
  assert.equal(await copy.getFirstAsync("SELECT value FROM settings WHERE key='profile_currency'"),null);
  await again.api.stageCurrency('USD');
  const reopened=await boot('USD');
  assert.equal((await reopened.db.getFirstAsync('SELECT amount FROM transactions')).amount,1000);
  assert.equal(reopened.settings.lockEnabled(),true);
  for(const item of stores.values()) assert.equal((await item.getFirstAsync('PRAGMA integrity_check')).integrity_check,'ok');
  console.log('Currency books OK. Empty first launch and CNY/GBP/USD/EUR storage isolation, original CNY path, device lock, hidden totals, inverse rates, export and pre-restore checks.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
  for(const item of stores.values())item.raw.close();
  copy?.raw.close();
});
