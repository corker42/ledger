const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');
const src = readFileSync(require.resolve('../src/utils/numberMotion.ts'), 'utf8');
const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const mod = {};
new Function('exports', outputText)(mod);

for (const [a,b,mask] of [
  ['¥5,084.99', '¥5,085.99', '.....5...'],
  ['31.00', '34.50', '.4.5.'],
  ['¥9.99', '¥10.00', '.10.00'],
  ['-10.00', '10.00', '.....'],
  ['9.50', '9.5', '...'],
  ['4', '44', '4.'],
  ['999', '1,999', '1....'],
  ['9', '9.', '..'],
  ['9.', '9.5', '..5'],
  ['12', '12', '..'],
  ['¥8.00', '****', ''],
  ['****', '¥8.00', ''],
  ['输入新金额', '8', '']
]) {
  const result = mod.changedPlaces(a,b).map((changed, i) => changed ? b[i] : '.').join('');
  assert.equal(result, mask, a + ' -> ' + b);
}
console.log('金额变位核对通过，覆盖跨位、分组、小数、负数、相同金额、隐藏和恢复等 13 个场景。');
