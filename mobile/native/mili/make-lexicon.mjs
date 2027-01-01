// Regenerate the small, closed vocabulary using Kevin Zhou's official bilingual WASM demo.
// Only the generated pronunciations, not the WASM or general reading model, go into Android.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const folder=process.argv[2];
if (!folder) throw Error('Pass the local demo runtime directory');
function input(file) {
  const bytes=readFileSync(resolve(folder,file));
  assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,10),file.split('-')[1].split('.')[0]);
  return bytes;
}
const js=input('simd-5ee3ea3ee9.js');
const lib=await import('data:text/javascript;base64,'+js.toString('base64'));
lib.initSync({module:input('simd-68dad90c80.wasm')});
const reader=new lib.Mili();
reader.load_yomi(input('yomi-fe32d8f5f5.gguf'));
function copy(bytes) {
  const ptr=lib.reserve(bytes.length);
  new Uint8Array(lib.wasm_memory().buffer,ptr,bytes.length).set(bytes);
}
const trunk=input('trunk-7d906c8c84.gguf');
copy(trunk);reader.load_trunk();
const key='chibi-tts.input.symbols';
let pos=trunk.indexOf(key)+key.length;
assert.equal(trunk.readUInt32LE(pos),9);assert.equal(trunk.readUInt32LE(pos+4),8);
assert.equal(trunk.readBigUInt64LE(pos+8),111n);
pos+=16;
const symbols=Array.from({length:111},()=>{
  const len=Number(trunk.readBigUInt64LE(pos));pos+=8;
  const word=trunk.toString('utf8',pos,pos+len);pos+=len;return word;
});
assert.deepEqual([1,2,5,7,8].map(n=>symbols[n]),['<bos>','<eos>','#1',',','.']);
const chinese = [
  ...'零一二三四五六七八九十百千万亿负元角分月是',
  '美元','美分','欧元','欧分','英镑','便士',
  '这是一段试听','本月支出','示例账单','这趟付了','已收回','这趟你自己花了','未到账的款项还没有扣除',
  '这趟预计花费','比原来少了','比原来多了','以下是试算','当天','没有符合条件的记录',
  '支出','收入','工资收入','收支结余','这笔支出','充值优惠','充值实付','充值到账','筛选后的支出',
  '比前一天','比上个月','没有变化','多了','少了'
];
const english = new Set((
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen '+
  'twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion trillion and minus '+
  'yuan fen dollar dollars cent cents euro euros pound pounds penny pence '+
  'january february march april may june july august september october november december '+
  'this is a sample you spent data paid got back your share pending payments are not deducted estimated cost '+
  'less than before more estimate only that day in no matching entries filtered spending totaled change from the previous month '+
  'income salary net cash flow purchase top up savings amount for ups credit received'
).split(' '));
const words={};
for (const term of [...chinese,...english]) {
  const lines=JSON.parse(reader.read(term));
  assert.equal(lines.length,1,term);
  const {symbols:syms,tones,pinyin}=lines[0];
  const sequence=syms.slice(1,-1).map((symbol,k)=>{
    const id=symbols.indexOf(symbol);
    assert.ok(id>4 && tones[k+1]<=8,term+' '+symbol);
    return id*16+tones[k+1];
  });
  assert.ok(sequence.length,term);
  words[term]=sequence;
  if (chinese.includes(term)) console.log(term,pinyin.join(' '));
  else if (['a','in','may','march','read','minus','cash','fen','yuan','credit','us','spent','ups','that','penny','are'].includes(term))
    console.log(term,syms.slice(1,-1).join(' '));
}
// Stable ids are checked above, and use the same 4-bit tone offset as the Rust renderer.
writeFileSync(new URL('../../src/speech/lexicon.json',import.meta.url),JSON.stringify(words,null,0)+'\n');
console.log(Object.keys(words).length+' pronunciations generated.');
