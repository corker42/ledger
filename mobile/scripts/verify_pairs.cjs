// Synthetic days only. No React, device, database or filesystem ledger access.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  const source = readFileSync(path.join(__dirname, '../src', name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const out = {};
  modules.set(name, out);
  new Function('require', 'exports', outputText)(id => {
    assert.ok(id.startsWith('.'), 'Expected local pure modules');
    return load(path.posix.join(path.posix.dirname(name), id));
  }, out);
  return out;
}

const { blindClue, buildPairs, previewClues, priceLines } = load('day/pairs');
const { sampleOutings } = load('day/sample');
const { setDisplayLanguage } = load('i18n');
const title = row => row.note;

for (const language of ['zh', 'en']) {
  setDisplayLanguage(language);
  const rows = Object.freeze(sampleOutings().map(Object.freeze));
  const deck = buildPairs(rows, title);
  assert.equal(deck.invalid, false);
  assert.ok(deck.pairs.length > 1);
  assert.ok(deck.pairs.every(pair => pair.close && pair.a.date !== pair.b.date));
  assert.deepEqual(deck, buildPairs([...rows].reverse(), title));
  const first = deck.pairs[0];
  assert.deepEqual([first.a.date, first.b.date], ['2026-12-26', '2026-12-20']);
  assert.deepEqual([first.a.paid, first.a.returned, first.a.net, first.b.net], [26050, 13100, 12950, 12900]);
  const pairIds = new Set();
  for (const pair of deck.pairs) {
    pairIds.add([pair.a.date, pair.b.date].sort().join(','));
    const lines = priceLines(pair);
    assert.equal(lines.reduce((sum, line) => sum + line.gap, 0), pair.a.net - pair.b.net);
    for (let i = 1; i < lines.length; i++) assert.ok(Math.abs(lines[i - 1].gap) >= Math.abs(lines[i].gap));
    for (const side of ['a', 'b']) {
      assert.equal(lines.reduce((total, line) => total + (line[side] ?? 0), 0), pair[side].net);
    }
  }
  assert.equal(pairIds.size, deck.pairs.length);
}

setDisplayLanguage('zh');
const left = { ...sampleOutings()[0], date: '2027-01-01', amount: 100, note: '咖啡', category: '饮料', categoryId: 3 };
const right = { ...left, id: -2, date: '2026-12-31', amount: 85, note: '夜跑', category: '跑步', categoryId: 0 };
const pairs = (...rows) => buildPairs(rows, title).pairs;
assert.equal(pairs().length, 0);
assert.equal(pairs(left).length, 0);
assert.equal(pairs(left, { ...right, note: left.note }).length, 0);
assert.equal(pairs(left, right)[0].close, true);
assert.equal(pairs(left, { ...right, amount: 84 })[0].close, false);
assert.equal(pairs({ ...left, received: 100 }, { ...right, received: 85 })[0].close, true);
const extra = { ...left, id: -3, note: '奶茶', time: null, amount: 10, target: 10, kind: 'refund' };
const adjusted = pairs({ ...left, received: 100 }, extra, { ...right, received: 85 })[0];
assert.equal(adjusted.a.net, 10, 'Pending refund does not offset net spending');
assert.deepEqual(adjusted.a.entries.map(entry => entry.id), [-1, -3]);
assert.deepEqual(priceLines(adjusted).map(({ id, a, b }) => [id, a, b]), [[3, 10, null], [0, null, 0]]);
const nullCategory = pairs({ ...left, categoryId: null }, { ...right, categoryId: null })[0];
assert.equal(priceLines(nullCategory)[0].gap, 15);
const duplicates = priceLines(pairs(left, { ...right, category: left.category, group: '旅行' })[0]);
assert.equal(duplicates.length, 2);
assert.notEqual(duplicates[0].name, duplicates[1].name);
for (const amount of [-1, 0.01, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
  assert.equal(buildPairs([{ ...left, amount }, right], title).invalid, true);
}
assert.equal(buildPairs([{ ...left, received: 101 }, right], title).invalid, true);
assert.equal(buildPairs([{ ...left, amount: Number.MAX_SAFE_INTEGER }, extra, right], title).invalid, true);
for (const note of ['¥88.00', '公交 ２０元', '九块钱', 'lecture $9', '12月21日', '周六夜宵', '四月二日', 'USD 12.34']) {
  assert.equal(blindClue({ ...left, note }, title), left.category);
}
assert.equal(blindClue({ ...left, note: '热茶\n  喝完' }, title), '热茶 喝完');
assert.equal(blindClue({ ...left, note: '￥', place: '24号', group: '1', category: '5元' }, title), '一笔消费');
assert.deepEqual(previewClues({ clues: ['a','b','c','d','e','f'] }, { clues: ['a','b','c','d','e','g'] }), ['a','b','c','f']);
console.log('TwoDays OK: bilingual deck, blind clues, exact cents, receipts, null vs zero, thin samples and overflow.');
