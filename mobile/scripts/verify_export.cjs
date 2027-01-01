// 导出测试只处理内存内的构造数据，不触发系统分享。
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const path=require('node:path');
function moduleOf(name){
  const src=fs.readFileSync(path.join(__dirname,'../src/utils',name+'.ts'),'utf8');
  const {outputText}=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  const out={};
  new Function('require','exports',outputText)(id=>{
    if(['./csv','./money','./exchange'].includes(id))return moduleOf(id.slice(2));
    throw Error(id);
  },out);
  return out;
}
const {csvBook,xlsxBook}=moduleOf('exportBook');
const {parseCsvRows}=moduleOf('csv');
const input={date:'2025-03-08',time:'12:30',type:'expense',amount:1299,
  category_name:'苹果',parent_category_name:'水果',parent_category_id:2,root_category_id:1,
  root_category_name:'餐饮',ledger_name:'工作',account_name:'@账本',note:'  =1+2',place:'A&B<门店>\n池塘',
  tags:'["周末","散步"]',status:'done'};
const rows=[input,{...input,status:'pending',amount:1,type:'income',note:'\t-1+1'}];
const csv=parseCsvRows(csvBook(rows));
assert.equal(csv.length,3);
assert.equal(csv[1][3],'12.99');
assert.deepEqual(csv[1].slice(4,7),['餐饮','水果','苹果']);
assert.equal(csv[1][8],"'@账本");
assert.equal(csv[1][11],"'  =1+2");
assert.equal(csv[1][12],input.place);
assert.equal(csv[2][3],'0.01');
assert.equal(csv[2][11],"'\t-1+1");
assert.equal(csv[2][14],'待确认');
const extra=[{...input,type:'transfer',amount:9750,credited:10000},{...input,amount:7212,
  fx_json:JSON.stringify({amount:1000,rate:'7.212',currency:'USD'})}];
const expanded=parseCsvRows(csvBook(extra));
assert.deepEqual(expanded[1].slice(2,4),['充值','97.50']);
assert.deepEqual(expanded[1].slice(15,17),['100.00','2.50']);
assert.deepEqual(expanded[2].slice(17,21),['USD','10.00','7.212','手填']);
assert.throws(()=>csvBook([{...extra[1],amount:22}]),/汇率异常/);
const data=Buffer.from(xlsxBook(rows.concat(extra)));
const tail=data.length-22;
assert.equal(data.readUInt32LE(tail),0x06054b50);
assert.equal(data.readUInt16LE(tail+10),5);
let offset=data.readUInt32LE(tail+16);
const entries=new Map();
for(let i=0;i<5;i++){
  assert.equal(data.readUInt32LE(offset),0x02014b50);
  const local=data.readUInt32LE(offset+42);
  const n=data.readUInt16LE(offset+28);
  const key=data.toString('utf8',offset+46,offset+46+n);
  assert.equal(data.readUInt32LE(local),0x04034b50);
  const start=local+30+n;
  const raw=data.subarray(start,start+data.readUInt32LE(local+18));
  assert.equal(require('node:zlib').crc32(raw),data.readUInt32LE(offset+16));
  entries.set(key,raw.toString());
  offset+=46+n;
}
assert.equal(offset,tail);
const xml=entries.get('xl/worksheets/sheet1.xml');
assert(xml.includes('D2"><v>12.99</v>'));
assert(xml.includes('D3"><v>0.01</v>'));
assert(xml.includes('A&amp;B&lt;门店&gt;'));
assert(!xml.includes('<f>'));
assert(xml.includes('L2" t="inlineStr"'));
assert(xml.includes('Q4"><v>2.50</v>'));
assert(xml.includes('T5"><v>7.212</v>'));
assert(xml.includes('autoFilter ref="A1:X5"'));
if(process.argv.includes('--stdout')) process.stdout.write(data.toString('base64'));
else console.log('Export OK. UTF-8 CSV, safe literal text, XLSX ZIP/CRC, three-level categories, numeric cents, escaped markup and pending entries.');
