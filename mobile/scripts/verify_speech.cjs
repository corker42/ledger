// Synthetic amounts only. Exercise exactly the same utterance builder as the Android UI.
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const path=require('node:path');
const directory=path.resolve(__dirname,'../src/speech');
function read(name) {
  const {outputText}=ts.transpileModule(fs.readFileSync(path.join(directory,name+'.ts'),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
  });
  const out={};
  new Function('exports','require',outputText)(out,id=>require(path.resolve(directory,id)));
  return out;
}
const {speakMoney,narrationLines}=read('narration');
const {encodeSpeech}=read('encode');
const check=(n,expected,c='CNY',lang='zh')=>assert.equal(speakMoney(n,c,lang),expected);
for(const [n,words] of [
  [0,'零元'],[1,'一分'],[5,'五分'],[10,'一角'],[50,'五角'],[51,'五角一分'],[101,'一元零一分'],
  [-108,'负一元零八分'],[1000,'十元'],[1010,'十元一角'],[1100,'十一元'],[11111,'一百一十一元一角一分'],
  [17050,'一百七十元五角'],[120830,'一千二百零八元三角'],[1000500,'一万零五元'],
  [1001000,'一万零一十元'],[1050000,'一万零五百元'],[10500100,'十万五千零一元'],
  [10010000000,'一亿零一十万元'],[10000000100,'一亿零一元'],[10001000100,'一亿零一万零一元']
]) check(n,words);
check(103,'一美元零三美分','USD');check(-220,'负二欧元二十欧分','EUR');check(1205,'十二英镑零五便士','GBP');
check(101,'one pound and one penny','GBP','en');check(130,'one euro and thirty cents','EUR','en');
check(20,'zero dollars and twenty cents','USD','en');check(120830,'one thousand two hundred eight yuan and thirty fen','CNY','en');
for(const n of [NaN,1.1,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>speakMoney(n,'CNY','zh'));
assert.throws(()=>encodeSpeech('1,208.30元。','zh'));
assert.throws(()=>encodeSpeech('Private merchant name.','en'));
const cases=[];
assert.deepEqual(narrationLines({kind:'preview'},'CNY','zh'),['这是一段试听。']);
assert.deepEqual(narrationLines({kind:'preview'},'USD','en'),['This is a sample.']);
const sample={kind:'summary',metric:'expense',month:'2026-12',value:120830,comparison:122330};
assert.deepEqual(narrationLines(sample,'CNY','zh'),['十二月，支出是一千二百零八元三角。','比上个月少了十五元。']);
assert.deepEqual(narrationLines({...sample,empty:true},'CNY','zh'),['十二月，没有符合条件的记录。']);
assert.equal(narrationLines({...sample,currency:'USD'},'GBP','zh')[0].endsWith('美元三十美分。'),true);
assert.equal(narrationLines({...sample,comparison:120830},'CNY','zh')[1],'比上个月没有变化。');
assert.equal(narrationLines({...sample,trial:true},'CNY','zh')[0],'以下是试算。');
const trip={kind:'trip',value:17050,paid:30150,received:13100,pending:500};
assert.deepEqual(narrationLines(trip,'CNY','zh'),['这趟付了三百零一元五角。','已收回一百三十一元。','这趟你自己花了一百七十元五角。','未到账的款项还没有扣除。']);
assert.deepEqual(narrationLines({kind:'plan',value:14200,original:17050},'CNY','zh'),['这趟预计花费一百四十二元。','比原来少了二十八元五角。']);
cases.push(sample,trip,{kind:'preview'},{...sample,day:true,trial:true,empty:true},{...sample,comparison:120830},{...sample,filtered:true});
for(let i=1;i<=12;i++) cases.push({...sample,month:'2026-'+String(i).padStart(2,'0')});
for (const value of [0,1,9,10,51,100,101,102,110,235,1111,10520,17050,12345678,987654321,9999999999999,Number.MAX_SAFE_INTEGER]) {
  for (const metric of ['expense','net','income','entry','credited','paid','saved','salary']) {
    cases.push({...sample,metric,value:metric==='net'?-value:value,comparison:99,day:false});
  }
  cases.push({kind:'plan',value,original:400},{...sample,day:true,comparison:value},{...sample,value,trial:true});
}
let longest=0, count=0;
for (const lang of ['zh','en']) for(const currency of ['CNY','EUR','GBP','USD']) {
  for(const item of cases) {
    const lines=narrationLines(item,currency,lang);
    assert.ok(lines.length>0&&lines.length<=6);
    for (const line of lines) {
      let seq;
      try {seq=encodeSpeech(line,lang);}catch(e){throw new Error(line+' '+e.message);}
      longest=Math.max(longest,seq.length); count++;
      assert.equal(seq[0],16); assert.equal(seq.at(-1),32);assert.equal(seq.at(-2),128);
      assert.ok(seq.every(n=>Number.isInteger(n)&&n>=16&&(n>>4)<=110&&(n&15)<=8));
    }
  }
}
console.log('Speech: '+count+' lines verified in four currencies, zh/en. Longest '+longest+' symbols.');
if(process.argv.includes('--fixture')){
  const data=[sample,trip,{kind:'plan',value:14200,original:17050},{kind:'preview'}].flatMap(item=>['zh','en'].map(lang=>{
    const lines=narrationLines(item,'CNY',lang); return {lines,lang,sequences:lines.map(line=>encodeSpeech(line,lang))};
  }));
  fs.writeFileSync(process.argv[process.argv.indexOf('--fixture')+1],JSON.stringify(data));
}
