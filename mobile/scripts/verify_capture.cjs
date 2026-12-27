// node scripts/verify_capture.cjs — exercises actual TS entry points, with SQLite and an in-memory file adapter.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),z=require('node:zlib');
const {DatabaseSync}=require('node:sqlite'),ts=require('typescript');
const {createRequire}=require('node:module');
const store=new Map(),sql=new DatabaseSync(':memory:');
const adapter={
 runAsync:async(s,args=[])=>sql.prepare(s).run(...args),
 getAllAsync:async(s,args=[])=>sql.prepare(s).all(...args),
 getFirstAsync:async(s,args=[])=>sql.prepare(s).get(...args)??null,
};
const mocks={
 'expo-sharing':{isAvailableAsync:async()=>false},
 '../db':{getDb:async()=>({...adapter,withExclusiveTransactionAsync:async f=>{
   sql.exec('BEGIN');
   try{await f(adapter);sql.exec('COMMIT')}
   catch(e){sql.exec('ROLLBACK');throw e}
 }})},
 'expo-file-system':{FileMode:{ReadOnly:'r'},Paths:{cache:'cache'},File:class {
  constructor(...args){this.uri=args.join('/')}
  get size(){return store.get(this.uri)?.length??0}
  get exists(){return store.has(this.uri)}
  create({overwrite}){assert.ok(overwrite||!this.exists);store.set(this.uri,Buffer.alloc(0))}
  async write(content){store.set(this.uri,Buffer.from(content))}
  open(){let ptr=0;const f=this;return {get offset(){return ptr},readBytes:async n=>{const b=store.get(f.uri).subarray(ptr,ptr+n);ptr+=b.length;return b},
    writeBytes:async b=>{store.set(f.uri,Buffer.concat([store.get(f.uri),b]));ptr+=b.length},close(){}}}
 }},
 './attachments':{attachmentUri:k=>k,deleteAttachmentFiles:keys=>keys.forEach(k=>store.delete(k))}
};
const cache=new Map();
function use(filename) {
 if(cache.has(filename))return cache.get(filename);
 const local=createRequire(filename);
 const out={};cache.set(filename,out);
 const compiled=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 new Function('require','exports',compiled)(s=>mocks[s]??(s.startsWith('.')&&fs.existsSync(path.resolve(path.dirname(filename),s+'.ts'))?use(path.resolve(path.dirname(filename),s+'.ts')):local(s)),out);
 return out;
}
const src=name=>use(path.join(__dirname,'../src',name+'.ts'));
function xlsx(){
 const strings=['交易时间','交易类型','交易对方','商品','收/支','金额(元)','支付方式','当前状态','交易单号','商户单号','备注'];
 const xml='<sst>'+strings.map(s=>'<si><t>'+s+'</t></si>').join('')+'</sst>';
 const row1=strings.map((_,i)=>'<c r="'+String.fromCharCode(65+i)+'1" t="s"><v>'+i+'</v></c>').join('');
 const row2=['46000.5','商户消费','咖啡店','饮品','支出','18.5','零钱','支付成功','0123456789'].map((v,i)=>'<c r="'+String.fromCharCode(65+i)+'2" '+([0,5].includes(i)?'t="n"><v>'+v+'</v>':'t="inlineStr"><is><t>'+v+'</t></is>')+'</c>').join('');
 const sheet='<worksheet><sheetData><row r="1">'+row1+'</row><row r="2">'+row2+'</row></sheetData></worksheet>';
 const parts=[],index=[];let offset=0;
 for(const [key,str] of [['xl/sharedStrings.xml',xml],['xl/worksheets/sheet1.xml',sheet]]){
   const file=Buffer.from(key),data=Buffer.from(str),c=z.deflateRawSync(data),head=Buffer.alloc(30),ent=Buffer.alloc(46);
   head.writeUInt32LE(0x04034b50);head.writeUInt16LE(20,4);head.writeUInt16LE(8,8);
   head.writeUInt32LE(z.crc32(data),14);head.writeUInt32LE(c.length,18);head.writeUInt32LE(data.length,22);head.writeUInt16LE(file.length,26);
   ent.writeUInt32LE(0x02014b50);head.copy(ent,6,4,30);ent.writeUInt32LE(offset,42);index.push(ent,file);
   parts.push(head,file,c);offset+=30+file.length+c.length;
 }
 const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(2,8);e.writeUInt16LE(2,10);e.writeUInt32LE(Buffer.concat(index).length,12);e.writeUInt32LE(offset,16);
 return Buffer.concat([...parts,...index,e]);
}
async function test(){
 const {parseBillFile,billText}=src('utils/billFile');
 assert.equal(billText(Buffer.from('d6a7b8b6b1a6','hex')),'支付宝');
 const b=xlsx(),result=parseBillFile(b);
 assert.equal(result.source,'wechat');assert.equal(result.drafts.length,1);
 const d=result.drafts[0];
 assert.equal(d.amount,1850);assert.equal(d.time,'12:00');assert.equal(d.reference,'wechat:0123456789');
 assert.match(d.note,/咖啡店/);assert.throws(()=>parseBillFile(b.subarray(0,200)));
 const pay=parseBillFile(Buffer.from('交易时间,交易分类,交易对方,商品说明,收/支,金额,交易状态,交易订单号\n2026-12-11 10:23:34,交通,地铁,地铁,支出,4.20,交易成功,987654321'));
 assert.equal(pay.drafts[0].reference,'alipay:987654321');
 for(const label of ['商家订单号','商户单号','商家交易号']){
   const merchant=parseBillFile(Buffer.from('交易时间,交易分类,收/支,金额,'+label+'\n2026-12-11,交通,支出,4.20,987654321'));
   assert.equal(merchant.drafts[0].reference,undefined,'merchant IDs cannot identify a payment');
 }
 const {paymentDraft,photoCoordinates}=src('utils/capture');
 const sample=paymentDraft('商户名称：咖啡馆\n实付金额：￥19.50\n交易时间：2026/12/10 12:19');
 assert.equal(sample.amount,1950);assert.equal(sample.when.time,'12:19');assert.equal(sample.merchant,'咖啡馆');
 assert.equal(paymentDraft('¥122\n¥1').amount,null);
 assert.equal(photoCoordinates(new Uint8Array(8)),null);
 const gps=Buffer.alloc(165);gps.writeUInt16BE(0xffd8);gps.writeUInt16BE(0xffe1,2);gps.writeUInt16BE(161,4);gps.write('Exif',6);
 const t=gps.subarray(12);t.write('II');t.writeUInt16LE(42,2);t.writeUInt32LE(8,4);t.writeUInt16LE(1,8);
 function field(p,key,kind,count,val){t.writeUInt16LE(key,p);t.writeUInt16LE(kind,p+2);t.writeUInt32LE(count,p+4);t.writeUInt32LE(val,p+8)}
 field(10,0x8825,4,1,28);t.writeUInt16LE(4,28);
 field(30,1,2,2,78);field(42,2,5,3,84);field(54,3,2,2,69);field(66,4,5,3,108);
 [30,30,0,104,15,0].forEach((v,i)=>{t.writeUInt32LE(v,84+i*8);t.writeUInt32LE(1,88+i*8)});
 assert.equal(photoCoordinates(gps),'30.500000, 104.250000');
 const {MIGRATIONS}=src('db/schema');
 for(const m of MIGRATIONS){
   for(const stmt of m.statements)sql.exec(stmt);
   if(m.version===2)sql.exec("INSERT INTO ledgers(name,icon,color) VALUES('A','book','blue'),('B','book','green');INSERT INTO transactions(type,amount,date,ledger_id) VALUES('expense',105,'2026-12-01',1)");
 }
 assert.equal(sql.prepare('SELECT place FROM transactions WHERE id=1').get().place,'');
 const {importBills,previewBills,listLatestImports,undoImport}=src('repo/importBills');
 assert.deepEqual(await listLatestImports(),[]);
 const latest=async ledger=>(await listLatestImports()).find(b=>b.ledger_id===ledger);
 const batch=Array.from({length:5000},(_,n)=>({...d,reference:'wechat:'+n}));
 let s=performance.now();
 assert.equal((await importBills(1,batch,[],[])).imported,5000);console.log('5000 rows inserted, in-memory SQLite, ms',Math.round(performance.now()-s));
 const first=await latest(1);
 assert.equal(first.eligible,5000);
 assert.equal((await previewBills(1,batch)).inLedger,5000);
 assert.equal((await previewBills(2,batch)).inLedger,0);
 assert.equal((await importBills(1,batch,[],[])).duplicate,5000);
 assert.equal((await latest(1)).token,first.token,'all duplicates must not replace undo');
 assert.equal((await importBills(2,batch.slice(0,2),[],[])).imported,2);
 const other=await latest(2);
 const mixed=[batch[10],d,d,{...d,reference:null},{...d,reference:null},pay.drafts[0],{...pay.drafts[0],reference:'alipay:0123456789'}];
 const check=await previewBills(1,mixed);
 assert.equal(check.inLedger,1);
 assert.equal(check.inFile,1);
 assert.equal(check.missing,2);
 assert.deepEqual(check.states,['existing','new','repeated','unverified','unverified','new','new']);
 assert.equal((await importBills(1,mixed,[],[])).imported,5);
 const last=await latest(1);
 assert.equal(last.eligible,5);
 await assert.rejects(undoImport(first),'old dialog must not delete the new import');
 await assert.rejects(importBills(2,[...batch.slice(2,70),{...d,amount:-1}],[],[]));
 assert.equal(sql.prepare('SELECT count(*) n FROM transactions WHERE ledger_id=2').get().n,2);
 assert.equal((await latest(2)).token,other.token);
 await assert.rejects(importBills(99,[d],[],[]),'invalid target ledger');
 sql.exec(`UPDATE transactions SET note='补充备注' WHERE import_ref='wechat:0123456789';
           UPDATE transactions SET attachments='["invoice.pdf"]' WHERE import_ref='alipay:0123456789';
           DELETE FROM transactions WHERE import_ref='alipay:987654321';`);
 assert.equal((await latest(1)).eligible,2);
 await assert.rejects(undoImport(last),'eligibility change requires a fresh confirmation');
 assert.equal(await undoImport(await latest(1)),2);
 assert.equal(await latest(1),undefined);
 await assert.rejects(undoImport(last),'a consumed undo cannot run again');
 assert.equal(sql.prepare('SELECT count(*) n FROM transactions WHERE ledger_id=1').get().n,5003);
 assert.equal(sql.prepare('SELECT count(*) n FROM transactions WHERE note=?').get('补充备注').n,1);
 assert.equal(sql.prepare("SELECT attachments FROM transactions WHERE import_ref='alipay:0123456789'").get().attachments,'["invoice.pdf"]');
 assert.equal(sql.prepare('SELECT count(*) n FROM transactions WHERE id=1').get().n,1);
 // Expo exclusive transactions use their own connection. Cleanup must work even without FK cascades.
 sql.exec('PRAGMA foreign_keys=OFF');
 assert.equal(await undoImport(other),2);
 assert.deepEqual(await listLatestImports(),[]);
 assert.equal(sql.prepare('SELECT count(*) n FROM import_undo_rows').get().n,0);
 assert.equal((await importBills(2,batch.slice(0,2),[],[])).imported,2);
 sql.exec('PRAGMA foreign_keys=ON');
 const sameSize=await latest(2);
 await assert.rejects(undoImport(other),'even an equally sized new batch must be protected');
 assert.equal((await latest(2)).token,sameSize.token);
 const dinner=[
   {...d,amount:16800,reference:'wechat:dinner'},
   {...d,type:'income',amount:4200,reference:'wechat:paidback'},
   {...d,reference:'wechat:extra'},
 ];
 assert.equal((await importBills(2,dinner,[],[])).imported,3);
 sql.exec(`INSERT INTO settlement_links(expense_id,income_id,ledger_id)
   SELECT a.id,b.id,2 FROM transactions a JOIN transactions b ON a.ledger_id=b.ledger_id
    WHERE a.import_ref='wechat:dinner' AND b.import_ref='wechat:paidback'`);
 assert.equal((await latest(2)).eligible,1,'AA protects both directions');
 assert.equal(await undoImport(await latest(2)),1);
 assert.equal(sql.prepare('SELECT count(*) n FROM settlement_links').get().n,1);
 assert.equal(sql.prepare('SELECT count(*) n FROM transactions WHERE ledger_id=2').get().n,4);
 assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
 const exportedPath=await src('utils/exporter').exportJson();
 const data=JSON.parse(store.get(exportedPath).toString('utf8'));
 const expense=data.transactions.find(row=>row.import_ref==='wechat:dinner');
 const income=data.transactions.find(row=>row.import_ref==='wechat:paidback');
 assert.deepEqual(data.settlement_links,[{ledger_id:2,expense_id:expense.id,income_id:income.id}]);
 const {packBackup,unpackBackup}=src('utils/backup');
 store.set('photo.jpg',Buffer.alloc(700000,42)); store.set('invoice.pdf',Buffer.from('%PDF-example'));
 const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'taizhang-check-')),dest=path.join(tmp,'test.db');
 sql.prepare('VACUUM INTO ?').run(dest);
 const snapshot=fs.readFileSync(dest);fs.unlinkSync(dest);fs.rmdirSync(tmp);
 const file=await packBackup(snapshot,['photo.jpg','invoice.pdf']);
 await unpackBackup(file,async(buf,map)=>{assert.deepEqual(buf,snapshot);for(let [a,b] of map)assert.deepEqual(store.get(a),store.get(b))});
 store.get(file.uri)[file.size-2]^=1;
 await assert.rejects(unpackBackup(file,async()=>{throw Error('must never restore')}),/校验失败/);
 console.log('OK: XLSX, GBK, CSV, receipt text, GPS, migrations, duplicate preview, per-ledger undo, edit and attachment guards, rollback, backup and corrupt archive.');
}
test().catch(e=>{console.error(e);process.exitCode=1});
