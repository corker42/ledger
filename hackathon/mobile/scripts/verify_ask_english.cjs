// Transpile pure TypeScript modules only. No application database is opened.
const assert = require('node:assert/strict');
const ts = require('typescript');
const {readFileSync} = require('node:fs');
const {resolve, dirname} = require('node:path');
const cache=new Map();
function source(file) {
  if(cache.has(file)) return cache.get(file);
  const output={};
  const {outputText}=ts.transpileModule(readFileSync(file+'.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  });
  new Function('exports','require',outputText)(output,id=>
    id.startsWith('.')?source(resolve(dirname(file),id)):require(id));
  cache.set(file,output);
  return output;
}
const load=name=>source(resolve(__dirname,'../src',name));
const lang=load('i18n');
assert.equal(lang.initialLanguage('','zh-Hans-CN'),'zh');
assert.equal(lang.initialLanguage('','fr-FR'),'en');
assert.equal(lang.initialLanguage('en','zh-CN'),'en');
assert.equal(lang.initialLanguage('zh','en-US'),'zh');
const dates=load('utils/format');
lang.setDisplayLanguage('en');
assert.equal(lang.label('午餐'),'Lunch');
assert.equal(dates.cnMonth('2025-12'),'Dec 2025');
lang.setDisplayLanguage('zh');
assert.equal(dates.cnMonth('2025-12'),'2025年12月');
assert.equal(lang.label('午餐'),'午餐');
const { ask, checkPlan } = load('utils/explore');
const { compose } = load('utils/answer');
const entries = load('yearlab/scenario').makeYear().entries.filter(e=>e.type==='expense');
const vocab = entries.map(({place,category})=>({place,category,ancestors:category==='午餐'?['餐饮']:[]}));
const month='2025-12', context={lens:'place'};
const query=(text,filters=context)=>ask(text,filters,vocab,month);
const prompt='Why did lunch costs rise on Jiangling Road?';
const result=query(prompt);
assert.deepEqual(result,{month,selection:{lens:'drivers',category:'午餐',place:'杭州 · 江陵路'}});
const groups=compose({rows:entries.filter(e=>e.date.startsWith(month)),previous:entries.filter(e=>e.date.startsWith('2025-11')),month,budget:null},result.selection);
const effects=groups.blocks.find(b=>b.typeName==='Drivers').props;
assert.deepEqual([effects.countEffect,effects.meanEffect],[23000,319]);
assert.equal(query('Where did I spend this month?').selection.lens,'place');
assert.equal(query('Top category').selection.lens,'category');
assert.equal(query('Budget left').selection.lens,'budget');
assert.equal(query('Food only').selection.category,'餐饮');
assert.equal(query('Drinks in November').selection.category,'饮料');
assert.equal(query('Drinks in November').month,'2025-11');
assert.equal(query('Coffee in November'),null);
assert.equal(ask('Coffee only',context,[...vocab,{category:'Coffee',place:'',ancestors:[]}],month).selection.category,'Coffee');
assert.equal(query('How much did I spend on lunch？').selection.category,'午餐');
for(const question of ['How much did I spend in Paris？','How much did I spend in Zürich?', 'What’s my income in December?', 'How much did I spend at Joe’s Cafe?']){
  assert.equal(checkPlan({month,lens:'category',place:'',category:''},question,context,vocab,month),null,question);
}
assert.equal(query('Why more in June?').month,'2025-06');
assert.equal(query('Why more in June?').selection.lens,'change');
assert.equal(query('Why did lunch costs rise?').selection.lens,'drivers');
assert.equal(query('Compare November and December').month,'2025-12');
assert.equal(query('Why did lunch costs rise from November to December?').selection.lens,'drivers');
assert.equal(query('What changed from September to October?').month,'2025-10');
assert.equal(query('Lunch December 2024').month,'2024-12');
assert.deepEqual(query('Last month',result.selection),{month:'2025-11',selection:result.selection});
assert.deepEqual(query('All spending',result.selection),{month,selection:context});
for (const unknown of ['How much did I spend in Paris?', 'Delete lunch', 'Budget for lunch', 'Why did lunch change in November and June?', 'My income in December', 'How much did I spend last year?']) assert.equal(query(unknown),null,unknown);
const plan={month,lens:'drivers',category:'lunch',place:'Jiangling Road'};
assert.deepEqual(checkPlan(plan,prompt,context,vocab,month),result);
assert.equal(checkPlan({...plan,place:'Shanghai'},prompt,context,vocab,month),null);
console.log('English query checks passed.');
