'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const variant = process.argv[2];

function prepare() {
  if (process.argv.length !== 3 || !['ledger', 'yearlab'].includes(variant)) {
    throw new Error('用法 node scripts/prepare_variant.cjs ledger 或 yearlab');
  }
  const demo = variant === 'yearlab';
  const updates = [];
  function stage(relative, transform) {
    const file = path.join(root, relative);
    const current = fs.readFileSync(file, 'utf8');
    const next = transform(current);
    if (next == null) throw new Error('文件格式或内容与预期项目结构不符，未写入任何改动。' + relative);
    if (next !== current) updates.push({ file, next });
  }
  function entry(relative, plain, linked) {
    stage(relative, current => {
      const source = current.trim();
      if (![plain, linked].includes(source)) return null;
      return current.replace(source, demo ? linked : plain);
    });
  }

  const id = 'com.taizhang.' + variant;
  const name = demo ? '台账·体验年' : '台账';
  stage('android/app/build.gradle', text => {
    if (!/^\s*namespace\s+['"]com\.taizhang\.ledger['"]\s*$/m.test(text)) return null;
    if ((text.match(/^\s*applicationId\b/gm) || []).length !== 1) return null;
    const field = /^(\s*applicationId\s+)(['"])com\.taizhang\.(?:ledger|yearlab)\2(?=\s*$)/m;
    if (!field.test(text)) return null;
    return text.replace(field, (_, prefix, quote) => prefix + quote + id + quote);
  });
  stage('android/app/src/main/res/values/strings.xml', text => {
    const field = /(<string name="app_name">)台账(?:·体验年)?(<\/string>)/;
    if (text.split('name="app_name"').length !== 2 || !field.test(text)) return null;
    return text.replace(field, '$1' + name + '$2');
  });
  entry('src/YearLab.tsx',
    'export default function YearLab() { return null; }',
    "export {default} from './yearlab/YearLab';");
  entry('src/initialMonth.ts',
    'export async function initialMonth(_active:number|null):Promise<string|null> { return null; }',
    "export {initialMonth} from './yearlab/initialMonth';");

  for (const {file, next} of updates) {
    const tmp = file + '.' + randomUUID() + '.tmp';
    fs.writeFileSync(tmp, next, {flag: 'wx'});
    try {
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, {force: true});
    }
  }
  console.log(name + ' · ' + id + ' · 更新 ' + updates.length + ' 个文件');
}

try {
  prepare();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
