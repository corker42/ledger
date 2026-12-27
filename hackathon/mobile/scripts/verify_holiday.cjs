// Offline checks for v1.4. Use the TypeScript implementation with real category seed data.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file) {
  const source = fs.readFileSync(path.join(root, 'src', file + '.ts'), 'utf8');
  const result = {};
  new Function('exports', ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText)(result);
  return result;
}

const { WORLDS, THEMES, worldIndex, isPet, getPalette } = load('theme/tokens');
const { litDates, quickExpenses } = load('utils/holiday');
const { EXPENSE_CATEGORIES } = load('db/seed');
const art = require('../src/theme/art.json');
const winter = require('../src/theme/christmasIcons.json');
assert.equal(WORLDS.length, 5);
assert.equal(THEMES.length, 11);
assert.equal(worldIndex('christmas'), art.pets.length);
for (const { id } of THEMES) {
  const i = worldIndex(id);
  assert.ok(WORLDS[i]);
  if (isPet(id)) assert.equal(WORLDS[i].id, id);
  assert.ok(getPalette(id, true).primary);
  assert.ok(getPalette(id, false).text);
}
assert.ok(isPet('auto') && isPet('off') && isPet('christmas') && !isPet('night'));
assert.deepEqual(Object.keys(winter).sort(), Object.keys(art.icons[0]).sort());
assert.equal(new Set(Object.values(winter)).size, 29);
for (const uri of Object.values(winter)) {
  assert.ok(uri.startsWith('data:image/webp;base64,'));
  assert.equal(Buffer.from(uri.split(',')[1], 'base64').toString('ascii', 8, 12), 'WEBP');
}
for (const file of ['bell.webp', 'village.webp', 'holiday-icon.png', 'holiday-foreground.png']) {
  assert.ok(fs.statSync(path.join(root, 'assets', file)).size > 1024);
}
let id = 100;
const categories = EXPENSE_CATEGORIES.flatMap(({ name, children }) => {
  const parent = { name, id: id++, parent_id: null, type: 'expense' };
  return [parent, ...children.map(c => ({ ...c, id: id++, parent_id: parent.id, type: 'expense' }))];
});
assert.deepEqual(quickExpenses(categories).map(c => c.name), ['午餐','饮料','礼物','打车','电影演出']);
const custom = quickExpenses(categories.filter(c => c.name !== '礼物'));
assert.equal(new Set(custom.map(c => c.id)).size, 5);
assert.ok(custom.every(c => c.parent_id && c.name !== '礼物'));
assert.deepEqual(quickExpenses([{ type: 'income', name: '午餐', id: 1 }]), []);
assert.deepEqual(litDates(['2026-12-01', '2026-12-02', '2026-12-13'], '2026-12-01,2026-12-12,2026-11-01',
  '2026-12', '2026-12-12'), ['2026-12-01', '2026-12-02', '2026-12-12']);
assert.deepEqual(litDates([], '', '2026-12', '2026-12-12'), []);
console.log('Holiday: 5 worlds, 5 pets, 6 classic palettes, 29 WebPs, shortcuts & daily stars passed.');
