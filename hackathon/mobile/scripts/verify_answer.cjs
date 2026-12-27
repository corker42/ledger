// Exercise the actual OpenUI Lang parser and the app's TS modules against the bundled synthetic months.
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');
const {join,resolve,dirname}=require('node:path');
const modules = new Map();
function source(path) {
  if (modules.has(path)) return modules.get(path);
  const output = {};
  const {outputText} = ts.transpileModule(readFileSync(path+'.ts','utf8'),{
    compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  });
  new Function('exports','require',outputText)(output, id => id.startsWith('.')
    ? source(resolve(dirname(path),id)) : require(id));
  modules.set(path, output);
  return output;
}
const load = path => source(join(__dirname,'..','src',path));
const { makeYear } = load('yearlab/scenario');
const { compose, estimate, sum } = load('utils/answer');
const { ask } = load('utils/explore');
const { entries, budgets } = makeYear();
function monthRows(month) {
  return entries.filter(e => e.type==='expense' && e.date.startsWith(month)).map((e,id)=>({...e,id:id+1}));
}
const data = {month:'2025-06',rows:monthRows('2025-06'),previous:monthRows('2025-05'),
  budget:budgets.find(b=>b.month==='2025-06'&&b.category===null).amount};
const {selection} = ask('6月为什么多花了',{lens:'place'},data.rows,'2025-12');
const compare=compose(data,selection);
const names = view => view.blocks.map(b=>b.typeName);
assert.deepEqual(names(compare),['Balance','Changes','Originals']);
assert.equal(compare.blocks[0].props.spent,848087);
assert.equal(compare.blocks[0].props.last,571036);
const first = compare.blocks[1].props.rows[0];
assert.equal(first.typeName,'Bar');
assert.equal(first.props.amount-first.props.prior,329900);
assert.equal(compare.groups[first.props.index].name,'数码电器');
const december=compose({month:'2025-12',rows:monthRows('2025-12'),previous:monthRows('2025-11'),
  budget:null},{lens:'change'},1);
assert.equal(december.increase.name,'午餐');
assert.equal(december.increase.amount-december.increase.before,23319);
assert.equal(december.decrease.name,'数码电器');
assert.equal(december.decrease.before-december.decrease.amount,89900);
const lunch=compose({month:'2025-12',rows:monthRows('2025-12'),previous:monthRows('2025-11'),
  budget:null},{lens:'drivers',category:'午餐',place:'杭州 · 江陵路'});
assert.deepEqual(names(lunch),['Balance','Drivers','Nearby','Originals']);
assert.equal(sum(lunch.rows),44019);
assert.equal(sum(lunch.previous),20700);
assert.deepEqual({...lunch.blocks[1].props},{beforeCount:9,count:19,beforeMean:2300,mean:2317,
  countEffect:23000,meanEffect:319});
assert.equal(lunch.blocks[3].props.count,19);
function driverView(now,prior) {
  const rows=amounts=>amounts.map(amount=>({...data.rows[0],amount}));
  return compose({...data,rows:rows(now),previous:rows(prior)},{lens:'drivers'});
}
// 按上月未舍入均额折算。若先将 100 / 3 舍入到分，会把 4 笔错算成 132 分。
const rounded=driverView([25,25,25,25],[30,30,40]).blocks[1].props;
assert.equal(rounded.countEffect,33);
assert.equal(rounded.meanEffect,-33);
const fewer=driverView([25],[20,20]).blocks[1].props;
assert.equal(fewer.countEffect,-20);
assert.equal(fewer.meanEffect,5);
assert.equal(driverView([1,2],[1,1]).blocks[1].props.mean,2);
for(const [now,prior] of [[[],[]],[[],[100]],[[100],[]]]) {
  const missing=driverView(now,prior);
  const props=missing.blocks[1].props;
  assert.equal(props.beforeCount,prior.length);
  assert.equal(props.count,now.length);
  assert.equal(props.countEffect,0);
  assert.equal(props.meanEffect,0);
  assert.equal(names(missing).includes('Empty'),!now.length);
}
assert.throws(()=>driverView([1,2],[Number.MAX_SAFE_INTEGER]),/精确计算/);
assert.throws(()=>driverView([1.5,2.5],[1,2]),/整数分/);
assert.throws(()=>driverView([1,2],[-10,20]),/整数分/);
const budget=compose(data,{lens:'budget',place:'unmatched text'});
assert.equal(budget.blocks[1].typeName,'Forecast');
assert.equal(budget.blocks[1].props.limit,data.budget);
assert.deepEqual(estimate(data.budget,848087,10000),{cap:740000,left:-108087});
assert.deepEqual(estimate(0,5300,-10000),{cap:0,left:-5300});
assert.throws(()=>estimate(1.32,100,0));
assert.throws(()=>compose({...data,budget:1e16},{lens:'budget'}),/精确计算/);
assert.equal(estimate(Number.MAX_SAFE_INTEGER,0,10000).cap, Number.MAX_SAFE_INTEGER);
for(let i=1;i<=12;i++){
  const month='2025-'+String(i).padStart(2,'0');
  const pack={month,rows:monthRows(month),previous:[],budget:null};
  if(i>1) {
    const prior=monthRows('2025-'+String(i-1).padStart(2,'0'));
    const movement=compose({...pack,previous:prior},{lens:'drivers'}).blocks[1].props;
    assert.equal(movement.countEffect+movement.meanEffect,sum(pack.rows)-sum(prior));
  }
  const map=compose(pack,{lens:'place'});
  assert.equal(map.blocks[1].typeName,'MapPanel');
  for(const pin of map.blocks[1].props.pins){
    const place=map.groups[pin.props.index].name;
    assert.doesNotMatch(place,/App|平台|未填地点|在线课堂|服装旗舰店|品牌旗舰店|数码自营店|游戏商店/);
    const drill=compose(pack,{lens:'category',place});
    assert.ok(names(drill).includes('Nearby'));
    assert.equal(sum(drill.rows),pin.props.amount);
    assert.ok(drill.rows.every(r=>r.place===place));
  }
  assert.equal(map.groups.reduce((a,b)=>a+b.amount,0),sum(pack.rows));
}
const input = 'X"])\nroot = Forecast(20, 9999)';
const evil = compose({...data,rows:[{...data.rows[0],place:input,note:input,category:input}]},{lens:'place'});
assert.ok(!evil.program.includes(input));
assert.ok(!names(evil).includes('Forecast'));
assert.ok(names(compose({...data,rows:[]},{lens:'place'})).includes('Empty'));
console.log('OpenUI OK. All 12 demo months, count and average effects, comparable totals, drill-down amounts, budget scenario, untrusted labels and empty states.');
