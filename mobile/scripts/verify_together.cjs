// Synthetic days only. The same-day comparison does not open a database.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const ts = require('typescript');

function load(base) {
  const { outputText } = ts.transpileModule(readFileSync(base + '.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const out = {};
  new Function('require','exports',outputText)(name => load(resolve(dirname(base),name)), out);
  return out;
}

const { indexDays, suggestions, pickTopic, compareDays, dayDetail, nextDate, percent } =
  load(resolve(__dirname,'../src/day/togetherModel'));
let id = -1;
const entry = (date, categoryId, extra = {}) => Object.freeze({
  id: id--, date, time: null, categoryId, category: '同名', groupId: categoryId, group: '餐饮',
  note: '', place: '', amount: 101, received: 0, kind: null, target: null, ...extra,
});
const first = '2026-12-31', next = '2027-01-01', last = '2027-01-02';
const pair = [4,8];
const rows = Object.freeze([
  entry(next, 4, {time:'11:00'}),
  entry(first, 4, {amount:16800, received:12600, target:15500, kind:'aa'}),
  entry(first, 8, {time:'21:18'}),
  entry(first, 8, {amount:123,received:123,kind:'refund'}),
  entry(last, null, {amount:0}),
  entry('2026-11-01',8),
  entry('2026-10-10',4),
  entry('2026-10-10',8),
]);
const index = indexDays(rows);
assert.equal(index.topics.length, 2, 'Same names with distinct IDs must not merge');
assert.equal(index.dates.length, 5, 'Unclassified dates stay in the denominator');
assert.deepEqual(suggestions(index), [pair]);
const c = compareDays(index, pair);
assert.deepEqual(c.both,[first,'2026-10-10']);
assert.deepEqual(c.apart,[next]);
assert.deepEqual(c.bOnly,['2026-11-01']);
assert.equal(c.withA.length,3);
assert.equal(c.withoutA.length,2);
assert.deepEqual(dayDetail(index, first, pair).rows.map(r=>r.id),[rows[2].id,rows[1].id,rows[3].id]);
assert.equal(dayDetail(index, first, pair).total,4301, 'Linked receipts only; full refund contributes zero');
assert.equal(dayDetail(index, last, pair).total,0);
const busy = indexDays([...Array.from({ length:8 }, () => entry(first,3,{time:'09:30'})),
  entry(first,4,{time:'21:20'}),entry(first,8,{time:'23:10'})]);
const preview = dayDetail(busy,first,pair);
assert.deepEqual(preview.preview.map(row => row.categoryId),[3,3,3,3,4,8]);
assert.equal(preview.total,1010,'The total is for the whole day, including collapsed receipts');
assert.equal(compareDays(index,[4,4]),null);
assert.equal(compareDays(index,[1,4]),null);
assert.deepEqual(pickTopic(pair,0,8),[8,4]);
assert.deepEqual(pickTopic(pair,1,4),[8,4]);
assert.deepEqual(pickTopic(pair,0,12),[12,8]);
assert.deepEqual(pickTopic(pair,1,12),[4,12]);
assert.deepEqual(compareDays(index,[8,4]).apart,c.bOnly);
assert.equal(nextDate(c.both,next),first);
assert.equal(nextDate(c.both,first),'2026-10-10');
assert.equal(nextDate(c.both,'2026-10-10'),first);
assert.equal(nextDate([],first),first);
assert.equal(percent(0,0),'—');
assert.equal(percent(1,1000),'<1%');
assert.equal(percent(999,1000),'>99%');
assert.equal(percent(0,1),'0%');
assert.equal(percent(3,4),'75%');
assert.deepEqual(suggestions(indexDays([])),[]);
assert.deepEqual(suggestions(indexDays([entry(first,4)])),[]);
const tiny=indexDays([entry(first,4),entry(first,8)]);
assert.equal(compareDays(tiny,pair).withoutA.length,0);
const huge=indexDays([entry(first,4,{amount:Number.MAX_SAFE_INTEGER}),entry(first,8)]);
assert.equal(dayDetail(huge,first,pair).total,null);
const many=indexDays(Array.from({length:3000}, (_,i) =>
  entry(new Date(Date.UTC(2026,0,1+i%91)).toISOString().slice(0,10),i+1)));
assert.equal(many.topics.length,3000);
assert.equal(suggestions(many).length,190);
assert.equal(compareDays(many,[2999,3000]).apart.length,1);
console.log('Together OK — distinct days and IDs, sparse ledgers, reverse lookup, refunds, exact cents, 3,000 topics.');
