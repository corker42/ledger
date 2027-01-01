// Real SQLite and the app's TS modules. Only synthetic data, no network or emulator required.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const ts=require('typescript');
const db=new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const params=args=>args.length===1&&Array.isArray(args[0])?args[0]:args;
const adapter={
  runAsync:async(sql,...args)=>{
    const r=db.prepare(sql).run(...params(args));
    return {...r,lastInsertRowId:r.lastInsertRowid};
  },
  getAllAsync:async(sql,...args)=>db.prepare(sql).all(...params(args)),
  getFirstAsync:async(sql,...args)=>db.prepare(sql).get(...params(args))??null,
  withExclusiveTransactionAsync:async fn=>{
    db.exec('BEGIN IMMEDIATE');
    try {await fn(adapter);db.exec('COMMIT');}
    catch(e){db.exec('ROLLBACK');throw e;}
  },
};
adapter.withTransactionAsync=adapter.withExclusiveTransactionAsync;
const modules=new Map([['db',{getDb:async()=>adapter,activeCurrency:()=>'CNY'}]]);
const removed=[];
modules.set('utils/attachments',{parseAttachments:JSON.parse,deleteAttachmentFiles:files=>removed.push(...files)});
function load(name) {
  if(modules.has(name))return modules.get(name);
  const source=readFileSync(path.join(__dirname,'../src',name+'.ts'),'utf8');
  const {outputText}=ts.transpileModule(source,{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
  });
  const out={};
  modules.set(name,out);
  new Function('require','exports',outputText)(id=>{
    if(id.startsWith('.'))return load(path.posix.join(path.posix.dirname(name),id));
    if(['date-fns','date-fns/locale','@openuidev/lang-core'].includes(id))return require(id);
    throw Error('Unexpected import '+id);
  },out);
  return out;
}

const {MIGRATIONS,SCHEMA_VERSION}=load('db/schema');
const tx=load('repo/transactions');
const {getAccount,deleteAccount,netWorth}=load('repo/accounts');
const {assetHistory}=load('repo/portfolio');
const {readExplore}=load('repo/explore');
const {postTopUp,undoTopUp,SimilarTopUp,topUpSummary}=load('repo/topups');
const {templateDraft,templateFromTx,saveTemplate}=load('repo/templates');
const {copyPreset}=load('components/txActionsModel');
const {readDemo,lunch}=load('utils/demoLedger');
const {compose,sum}=load('utils/answer');
const {filterSpend}=load('utils/explore');
const {topUpTotals,localQuestion,all,expense,withoutLargest}=load('utils/ledgerQuestions');
const {parseCents,decimal,topUpMath,sumCents}=load('utils/money');
const fx=load('utils/exchange');
const {parseBillCsv}=load('utils/importer');
const {csvBook}=load('utils/exportBook');
const count=()=>db.prepare('SELECT COUNT(*) n FROM transactions').get().n;
const month='2025-12';
const range={start:month+'-01',end:month+'-31',ledgerId:1};
const balances=async()=>[(await getAccount(1)).balance,(await getAccount(2)).balance,(await netWorth()).total];
const input={type:'transfer',ledger_id:1,account_id:1,to_account_id:2,amount:9750,credited:10000,date:'2025-12-05',note:'test',time:'18:00'};

function migrate(){
  assert.equal(SCHEMA_VERSION,8);
  for(const m of MIGRATIONS){
    for(const sql of m.statements)db.exec(sql);
    db.exec('PRAGMA user_version='+m.version);
    if(m.version===7)db.exec(`
      INSERT INTO ledgers(name) VALUES ('日常'),('别的账本');
      INSERT INTO accounts(name,initial_balance) VALUES ('银行',100000),('储值卡',0);
      INSERT INTO categories(type,name) VALUES ('expense','午餐'),('income','工资');
      INSERT INTO transactions(type,amount,category_id,account_id,to_account_id,ledger_id,date,status)
        VALUES('expense',2345,1,1,NULL,1,'2025-12-05','done'),
              ('income',8000,2,1,NULL,1,'2025-12-05','done'),
              ('transfer',500,NULL,1,2,1,'2025-12-05','done'),
              ('expense',900,1,1,NULL,1,'2025-12-05','pending'),
              ('expense',1500,1,NULL,NULL,1,'2025-11-05','done');
      INSERT INTO budgets(month,amount) VALUES('2025-12',10000);
    `);
  }
  assert.equal(db.prepare("SELECT value FROM settings WHERE key='language'").get().value,'zh');
  assert.equal(count(),5);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM transactions WHERE credited IS NOT NULL OR fx_json IS NOT NULL').get().n,0);
}

async function checkPosting(){
  const emptyBook=await readExplore(2,month);
  for (const key of ['rows','previous','topups','priorTopups','incomes','priorIncomes','vocabulary']) {
    assert.deepEqual(emptyBook[key],[],key+' must remain empty when switching books');
  }
  assert.deepEqual(await balances(),[105155,500,105655]);
  const first=await postTopUp(input,null);
  const {row}=first;
  assert.equal(count(),6);
  assert.deepEqual(await balances(),[95405,10500,105905]);
  assert.equal((await assetHistory(month,2)).at(-1).balance,10500);
  assert.equal((await assetHistory(month)).at(-1).balance,105905);
  assert.deepEqual(await tx.periodSummary(range),{income:8000,expense:2345,net:5655,txCount:4});
  await assert.rejects(postTopUp(input,null),SimilarTopUp);
  await assert.rejects(tx.changeTxAmount(row,9500),tx.AmountConflict);
  await assert.rejects(deleteAccount(2),/充值/);
  await assert.rejects(tx.updateTransaction(row.id,{credited:100}),/CHECK/);
  for(const patch of [{amount:0},{amount:1.5},{amount:10001},{credited:0},{credited:10000.1},
    {account_id:2},{type:'income'},{category_id:1},{ledger_id:44},{fx_json:'{}'}]){
    await assert.rejects(postTopUp({...input,...patch},null),undefined,JSON.stringify(patch));
  }
  const card={name:'新卡',color:'#446655'};
  const newCard={...input,to_account_id:null};
  const findCard=()=>db.prepare('SELECT * FROM accounts WHERE name=?').get(card.name);
  await assert.rejects(postTopUp({...newCard,account_id:123},card));
  assert.equal(findCard(),undefined);
  const created=await postTopUp(newCard,card);
  assert.equal(findCard().id,created.row.to_account_id);
  await undoTopUp(created);
  assert.equal(findCard(),undefined);
  await assert.rejects(undoTopUp(created),/变化/);
  const second=await postTopUp({...input,amount:9500,status:'pending'},null);
  assert.deepEqual(await balances(),[95405,10500,105905]);
  assert.equal((await readExplore(1,month)).topups.length,1);
  await tx.updateTransaction(second.row.id,{status:'done'});
  await assert.rejects(undoTopUp(second),/变化/);
  assert.deepEqual(await balances(),[85905,20500,106405]);
  const full=await tx.getTransaction(row.id);
  assert.equal(copyPreset(full).credited,10000);
  const template=await saveTemplate(1,templateFromTx(full));
  assert.equal((await templateDraft(1,template)).credited,10000);
  const again=await postTopUp(input,null,true);
  await undoTopUp(again);
  const attached=await postTopUp({...input,date:'2025-12-08',attachments:['photo.jpg']},null);
  await assert.rejects(undoTopUp(attached),/凭证/);
  await tx.deleteTransaction(attached.row.id);
  assert.deepEqual(removed,['photo.jpg']);
  assert.equal(count(),7);
  await postTopUp({...input,ledger_id:2,amount:3100},null);
  await postTopUp({...input,date:'2025-11-05',amount:9100},null);
  const data=await readExplore(1,month);
  assert.deepEqual(topUpTotals(data.topups),{paid:19250,credited:20000,saved:750});
  assert.deepEqual(topUpTotals(data.priorTopups),{paid:9100,credited:10000,saved:900});
  assert.equal(topUpTotals((await readExplore(2,month)).topups).saved,6900);
  assert.deepEqual(await topUpSummary(1,range.start,range.end),{count:2,paid:19250,credited:20000,saved:750});
  assert.equal((await tx.listTransactions({ledgerId:1,onlyTopUps:true,status:'done',startDate:range.start,endDate:range.end})).length,2);
  const transfers={ledgerId:1,type:'transfer',status:'done',startDate:range.start,endDate:range.end};
  assert.equal((await tx.listTransactions({...transfers,excludeTopUps:true})).length,1);
  assert.equal((await tx.listTransactions({...transfers,onlyTopUps:true})).length,2);
  assert.equal((await tx.listTransactions(transfers)).length,3);
  const existing=await getAccount(2);
  const spending=await tx.createTransaction({type:'expense',ledger_id:1,category_id:1,account_id:2,date:input.date,amount:3000,note:'咖啡'});
  assert.equal((await getAccount(2)).balance,existing.balance-3000);
  assert.equal((await tx.periodSummary(range)).expense,5345);
  assert.equal((await topUpSummary(1,range.start,range.end)).saved,750);
  assert.equal(sum((await readExplore(1,month)).rows),5345);
  await tx.deleteTransaction(spending);
  assert.equal(sum(data.incomes),8000);
  assert.equal(sum(data.rows),2345);
  assert.equal(data.budget,10000);
  assert.equal(sum(data.previous),1500);
  const exported=csvBook([full]);
  assert.equal(parseBillCsv(exported).skipped,1,'A top-up must never re-import as an expense');
  return {data,first,second};
}

function checkQuestions({data,first,second}){
  const request=(q,flow=expense,selection=all,source=data)=>localQuestion(q,source,selection,flow,'2025-12-05');
  const anchored={kind:'topup',id:first.row.id,metric:'saved'};
  const purchase={kind:'entry',id:1};
  assert.equal(request('这笔钱花在哪里了？',purchase).flow.id,1);
  assert.equal(request('这笔钱花在哪里了？'),'unsupported');
  assert.equal(request('这笔省了多少？',purchase),'unsupported');
  const newer={...data,rows:[{...data.rows[0],id:999},...data.rows]};
  assert.equal(request('刚才那笔省了多少？',expense,all,newer),'unsupported');
  assert.equal(request('刚才那笔充值省了多少？',expense,all,newer).flow.id,second.row.id);
  assert.equal(request('和上个月相比呢？',purchase).selection.category,'午餐');
  assert.equal(request('这笔充值省了多少钱？').flow.choose,true);
  for(const q of ['这笔充值省了多少钱？','这笔省了多少？','How much did I save on this top-up?']) {
    assert.equal(request(q,anchored).flow?.id,first.row.id,q);
  }
  for(const q of ['刚才那笔省了多少？','刚刚那笔充值省了多少钱','How much did I save on the last top-up?'])
    assert.equal(request(q,anchored).flow?.id,second.row.id,q);
  assert.equal(request('充值一共省了多少钱？',anchored).flow.id,undefined);
  assert.equal(request('充值一共省了多少钱？',anchored).flow.metric,'saved');
  assert.equal(request('实付呢',anchored).flow.metric,'paid');
  assert.equal(request('上个月充值到账多少？',anchored).flow.metric,'credited');
  assert.equal(request('上个月充值到账多少？',anchored).month,'2025-11');
  assert.equal(request('和上个月相比呢？',anchored).flow.id,undefined);
  assert.equal(request('今天充值优惠多少？').flow.date,'2025-12-05');
  assert.equal(request('昨天花了多少钱？').flow.date,'2025-12-04');
  assert.equal(request('昨天收入多少？').flow.kind,'income');
  assert.equal(request('2024年2月29日结余多少').flow.date,'2024-02-29');
  assert.equal(request('2025-02-29结余多少'),'unsupported');
  assert.equal(request('本月结余多少？').flow.kind,'net');
  assert.equal(request('上个月呢？',{kind:'net'}).flow.kind,'net');
  assert.equal(request('上个月呢？',{kind:'income'}).month,'2025-11');
  assert.equal(request('最近哪些消费涨得最多？').selection.lens,'change');
  assert.equal(request('删除这笔充值'),'unsupported');
  assert.equal(request('张三的充值优惠多少'),'unsupported');
  assert.equal(request('如果去掉最大的一笔呢？',expense,{lens:'budget'}),'unsupported');
  const countBefore=count(), books=()=>db.prepare('SELECT COUNT(*) n FROM ledgers').get().n;
  const demo=readDemo('2025-12');
  const demoQuery=(q,flow=expense,selection=all)=>localQuestion(q,demo,selection,flow,'2025-12-31');
  const usd=readDemo('2025-12','7.20');
  const asUsd=compose(usd,lunch);
  const usdProps=asUsd.blocks.find(b=>b.typeName==='Drivers').props;
  assert.deepEqual([sum(asUsd.rows)-sum(asUsd.previous),usdProps.countEffect,usdProps.meanEffect],[3237,3196,41]);
  assert.equal(sum(demo.rows),508499);
  assert.equal(sum(demo.incomes),1708700);
  assert.equal(sum(demo.rows.filter(r=>r.date==='2025-12-31')),6140);
  assert.equal(demoQuery('今天呢').flow.date,'2025-12-31');
  assert.equal(expense.date,undefined,'A date cannot leak into the default scope');
  assert.equal(demoQuery('How much did I spend on lunch today?').selection?.category,'午餐');
  assert.equal(demoQuery('Coffee in March').month,'2025-03');
  assert.equal(demoQuery('Coffee in March').selection.coffee,true);
  assert(filterSpend(demo.rows,{coffee:true}).length>0);
  assert.equal(demoQuery('12月比11月多花了多少钱').selection.lens,'change');
  assert.equal(demoQuery('充值记录').flow.metric,'credited');
  assert.equal(demoQuery('那上个月呢',anchored).month,'2025-11');
  assert.equal(demoQuery('How about last month?',anchored).flow.metric,'saved');
  assert.equal(demoQuery('Top-ups').flow.metric,'credited');
  assert.equal(demoQuery('How much did I spend this month?',anchored).flow.kind,'expense');
  assert.equal(demoQuery('本月收入多少').flow.kind,'income');
  assert.equal(demoQuery('那本月支出呢',{kind:'income'}).flow.kind,'expense');
  assert.equal(demoQuery('What is my net cash flow this month?').flow.kind,'net');
  assert.equal(demoQuery('How much did I earn this month?').flow.kind,'income');
  assert.equal(demoQuery('How much did I save on top-ups this month?').flow.metric,'saved');
  assert.equal(demoQuery('Top-ups at Fake Cafe'),'unsupported');
  const personal={...data,vocabulary:[{category:'午餐',place:'The Coffee Bar',ancestors:[]}]};
  assert.equal(request('How much did I spend at The Coffee Bar?',expense,all,personal).selection.place,'The Coffee Bar');
  assert.equal(request('上个月呢？',expense,lunch).selection.place,lunch.place);
  const filtered=filterSpend(demo.rows,lunch);
  assert.equal(filtered.length,19);
  assert.equal(sum(filtered),44019);
  assert.equal(sum(filterSpend(demo.previous,lunch)),20700);
  const driver=compose(demo,lunch).blocks.find(b=>b.typeName==='Drivers').props;
  assert.deepEqual([driver.beforeCount,driver.count,driver.countEffect,driver.meanEffect],[9,19,23000,319]);
  const trim=request('如果去掉最大的一笔呢？',expense,lunch,demo);
  assert.equal(trim.flow.skipLargest,true);
  assert.deepEqual(trim.selection,lunch);
  const preview=withoutLargest(demo.rows,lunch);
  assert.equal(preview.largest.amount,Math.max(...filtered.map(r=>r.amount)));
  assert.equal(sum(filterSpend(preview.rows,lunch)),44019-preview.largest.amount);
  assert.equal(sum(filterSpend(demo.rows,lunch)),44019);
  const twins=[{id:1,amount:100},{id:2,amount:100}];
  assert.equal(withoutLargest(twins,all).rows.length,1);
  for(let i=1;i<=12;i++){
    const frame=readDemo('2025-'+String(i).padStart(2,'0'));
    assert(frame.rows.length>0&&frame.rows.every(r=>r.id<0));
    assert(frame.incomes.every(r=>r.id<0));
    for(const lens of ['place','change','budget','drivers','category'])assert(compose(frame,{lens}).blocks.length);
  }
  assert.equal(count(),countBefore);
  assert.equal(books(),2);
}

async function checkAmounts(){
  for(const input of ['1e4','-25','0','123.456','1,200','  .','100000000000'])assert.equal(parseCents(input),null);
  for(const n of [1,4,990,9000,9750,9999999999999])assert.equal(parseCents(decimal(n)),n);
  assert.equal(parseCents('９７．５０'),9750);
  assert.equal(topUpMath(10000,9750).discount,'2.5%');
  assert.equal(topUpMath(10000,10000).discount,'0%');
  assert.equal(topUpMath(100,101),null);
  assert.throws(()=>sumCents([Number.MAX_SAFE_INTEGER,1],n=>n),RangeError);
  for(const [query,amount,from,to] of [['100美元等于多少人民币','100','USD','CNY'],
    ['convert 5.25 GBP to EUR','5.25','GBP','EUR'],['汇率','1','USD','CNY'],['£7 in USD','7','GBP','USD']]){
    assert.deepEqual(fx.parseConversion(query),{amount,from,to},query);
  }
  assert.equal(fx.convertCents(1,'0.5'),1);
  assert.equal(fx.convertCents(1,'0.49999999'),null);
  assert.equal(fx.convertCents(1000,'7.2135'),7214);
  assert.equal(fx.convertCents(7214,'7.214',true),1000);
  for(const rate of ['0','-8','1e-2','1.123456789','1000000','Infinity'])assert.equal(fx.convertCents(100,rate),null);
  const stamp=Date.now()-1000,observed={feed:'live',at:stamp};
  const usd={currency:'USD',amount:1000,rate:'7.2135',observed};
  const json=JSON.stringify(usd);
  assert.deepEqual(fx.readFx(json,7214),usd);
  assert.equal(fx.readFx(json,7213),null);
  assert.equal(fx.readFx(JSON.stringify({...usd,observed:{feed:'bogus',at:2}}),7214),null);
  assert.equal(fx.readFx('}{',20),null);
  const id=await tx.createTransaction({type:'expense',ledger_id:1,category_id:1,amount:7214,fx_json:json,date:'2025-12-05'});
  const row=await tx.getTransaction(id);
  assert.equal(copyPreset(row).fx_json,json);
  await assert.rejects(tx.changeTxAmount(row,100),tx.AmountConflict);
  await assert.rejects(tx.updateTransaction(id,{...input,fx_json:json}),/原币/);
  await assert.rejects(tx.updateTransaction(id,{amount:9850}),/变化/);
  await assert.rejects(tx.updateTransaction(id,{amount:7214,fx_json:'{}'}),/原币/);
  assert.equal((await tx.getTransaction(id)).amount,7214);
  await assert.rejects(tx.createTransaction({type:'expense',ledger_id:1,amount:1.5,date:input.date}),RangeError);
  const now=Date.now();
  const quote=(at)=>({status:'live',as_of:new Date(at).toISOString()});
  const body={success:true,data:{base:'USD',rates:{CNY:7.2,GBP:0.8},quotes:{CNY:quote(stamp),GBP:quote(stamp-1000)}}};
  assert.deepEqual(fx.quoteFromTable(body,'live','GBP','CNY',now),{rate:'9',observed:{feed:'live',at:stamp-1000}});
  assert.equal(fx.quoteFromTable(body,'live','GBP','CNY',now+11*60000),null);
  const seen=[],controller=new AbortController();
  const hourly={base:'USD',rates:{CNY:7.3},timestamp:Math.floor(stamp/1000)};
  const result=await fx.latestQuote('USD','CNY',controller.signal,async(url,options)=>{
    seen.push(url);
    assert.equal(options.credentials,'omit'); assert.equal(options.method,'GET');
    assert(!('body' in options));
    return {ok:true,json:async()=>seen.length===1?{}:hourly};
  });
  assert.equal(result.rate,'7.3');
  assert.deepEqual(seen,Object.values(fx.providers));
  controller.abort();
  let calls=0;
  await assert.rejects(fx.latestQuote('EUR','CNY',controller.signal,async()=>{calls++;}));
  assert.equal(calls,0);
}

function checkUnits(){
  const {moneyUnits,parseBillCsv}=load('utils/importer');
  const {paymentDraft}=load('utils/capture');
  for (const [item,unit] of [['实付：人民币18.36','CNY'],['Paid: $18.36','USD'],['Total: £18.36','GBP'],['实付：18.36欧元','EUR'],['实付：18.36美元','USD'],['EUR 18.36','EUR']]){
    assert.deepEqual(moneyUnits(item),[unit]);
    assert.equal(paymentDraft(item,'image').amount,1836,item);
  }
  assert.deepEqual(moneyUnits('USD 5.00 / ¥36.20'),['CNY','USD']);
  assert.deepEqual(moneyUnits('咖啡18.36'),[]);
  assert.ok(moneyUnits('HK$18.36').includes('other'));
  assert.ok(moneyUnits('JPY 80').includes('other'));
  assert.equal(paymentDraft('Paid USD 1850','image').amount,null);
  const sheet=parseBillCsv('日期,类型,金额(USD),原币,本位币,状态\n2026-12-18,支出,10.10,CNY,USD,已入账\n2026-12-18,支出,9,EUR,USD,待确认\n2026-12-18,充值,100,,USD,已入账');
  assert.deepEqual(sheet.currencies,['USD']);
  assert.equal(sheet.drafts.length,1);
  assert.equal(sheet.drafts[0].amount,1010);
  assert.deepEqual(parseBillCsv('日期,类型,金额(元)\n2026-12-18,支出,3').currencies,['CNY']);
  assert.deepEqual(parseBillCsv('date,type,amount,currency\n2026-12-18,expense,£12.78,GBP\n2026-12-18,income,1,EUR').currencies,['GBP','EUR']);
  assert.deepEqual(parseBillCsv('date,type,amount,currency\n2026-12-18,expense,12,KWD').currencies,['other']);
}

async function checkWeb(){
  const {readWebBook}=load('utils/webLedger');
  const {previewWebImport,importWebBook}=load('repo/webImport');
  const raw=readFileSync(path.join(__dirname,'fixtures/askledger-v3.json'),'utf8');
  const sample=JSON.parse(raw);
  const clone=()=>JSON.parse(raw);
  const snapshot=()=>['transactions','ledgers','accounts','categories','budgets'].map(table=>db.prepare('SELECT count(*) AS n FROM '+table).get().n);
  const initial=snapshot();
  const priorNet=await netWorth();
  const preview=await previewWebImport(raw);
  assert.deepEqual(snapshot(),initial);
  assert.equal(preview.totals.expenses,12213);
  assert.equal(preview.totals.saved,250);
  assert.equal(preview.totals.credited,10000);
  assert.equal(preview.totals.foreign,1);
  assert.deepEqual(preview.missing,['2026-11','2026-12']);
  for(const mutate of [
    s=>s.format='AskLedger/4',s=>s.rows[0].id=1,s=>s.rows[1].amount=7213,
    s=>s.rows[2].category='bad',s=>s.rows[1].fx.inverse='no',s=>s.rows[2].time='25:99',
    s=>s.rows[2].note='x'.repeat(181),s=>s.rows[2].sample=true,s=>s.rows[4].date='2026-02-29',
    s=>s.budgets['2025-01']=1.5,s=>s.rows[1].fx.currency='CNY',s=>s.rows[3].credited=8000,
    s=>delete s.rows[3].credited,s=>s.rows[3].to='bank',s=>s.rows[3].amount=12.5,
    s=>s.rows[3].category='转账',s=>s.format='AskLedger/2',s=>s.rows[0].account='constructor',
    s=>s.rows[3].fx=s.rows[1].fx,s=>s.rows[2].credited=5000,s=>s.rows[4].tag='x\0y',
  ]) {
    const test=clone();mutate(test);
    assert.throws(()=>readWebBook(JSON.stringify(test)),undefined,String(mutate));
  }
  const first=clone();
  first.rows=first.rows.filter(r=>r.id===1||r.id===2);
  first.format='AskLedger/1';
  assert.equal(readWebBook(JSON.stringify(first)).rows.length,2);
  first.currency='GBP';
  await assert.rejects(previewWebImport(JSON.stringify(first)),/GBP/);
  first.format='AskLedger/2';first.currency='CNY';first.rows.push(sample.rows[1]);
  assert.equal(readWebBook(JSON.stringify(first)).rows.length,3);
  db.exec("CREATE TRIGGER synthetic_failure BEFORE INSERT ON transactions WHEN NEW.credited IS NOT NULL BEGIN SELECT RAISE(ABORT,'stop_test_import'); END;");
  await assert.rejects(importWebBook(preview,true,true),/stop_test_import/);
  assert.deepEqual(snapshot(),initial,'Failed import must roll back new accounts, categories and book');
  db.exec("DROP TRIGGER synthetic_failure; INSERT INTO budgets(month,amount) VALUES('2026-12',12345)");
  const {ledgerId,addedBudgets}=await importWebBook(preview,true,false);
  assert.equal(addedBudgets,1);
  assert.equal(db.prepare("SELECT amount FROM budgets WHERE month='2026-12'").get().amount,12345);
  assert.equal(db.prepare("SELECT amount FROM budgets WHERE month='2026-11'").get().amount,60000);
  assert.deepEqual(await netWorth(),priorNet);
  const data=await readExplore(ledgerId,'2026-12');
  assert.deepEqual(topUpTotals(data.topups),{paid:9750,credited:10000,saved:250});
  assert.equal(sum(data.rows),10214);
  assert.equal(sum(data.incomes),100000);
  assert.equal(sum(data.previous),1999);
  const charge=data.topups[0];
  const row=await tx.getTransaction(charge.id);
  assert.equal((await getAccount(row.account_id)).balance,76037);
  assert.equal((await getAccount(row.to_account_id)).balance,7000);
  const meal=data.rows.find(r=>r.category==='午餐');
  assert.equal(meal.place,'江陵路');
  assert.deepEqual(JSON.parse(meal.tags),['工作日']);
  assert.equal(JSON.parse(data.rows.find(r=>r.category==='晚餐').fx_json).rate,'7.2135');
  const after=snapshot();
  await assert.rejects(previewWebImport(raw),/重复/);
  await assert.rejects(importWebBook(preview,true,true),/重复/);
  assert.deepEqual(snapshot(),after);
  const large=clone();
  large.rows=Array.from({length:20000},(_,i)=>({...sample.rows[5],id:i+101,category:'苹果',amount:1}));
  large.budgets={'2026-10':11111};
  const full=await previewWebImport(JSON.stringify(large));
  const imported=await importWebBook(full,false,true);
  assert.equal(imported.addedBudgets,0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE ledger_id=?').get(imported.ledgerId).n,20000);
  large.rows.push({...large.rows[0],id:999999});
  assert.throws(()=>readWebBook(JSON.stringify(large)));
  console.log('AskLedger v1-v3 OK. Original amounts, paths, shared budgets, duplicate guard, forced rollback, 20,000 entries.');
}

async function main(){
  checkUnits();
  migrate();
  checkQuestions(await checkPosting());
  await checkAmounts();
  await checkWeb();
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  console.log('V2 OK. Upgrade, balances, pending, receipts, undo, duplicates, templates, questions, isolated test fixtures, cents and offline FX.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.close());
