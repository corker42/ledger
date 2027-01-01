// Offline only. Never print a match, a private filename, process output or an absolute path.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const root = path.resolve(__dirname, '../..');
const speech = 'mobile/modules/ledger-speech/android/src/main/assets/mili/';
const labels = ['LICENSE.txt', 'NOTICE-mili-tts.txt', 'NOTICE-chibi.txt', 'NOTICE-English.txt'];
const maximum = 256 * 1024 * 1024;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const normalized = bytes => bytes.toString('utf8').replace(/\r\n/g, '\n').trim();
class Blocked extends Error {}
const fail = reason => { throw new Blocked(reason); };
const read = file => {
  const entry = fs.lstatSync(file);
  if (!entry.isFile() || entry.size > maximum) fail('unsupported file, link or size');
  return fs.readFileSync(file);
};
function run(program, args, input) {
  return execFileSync(program, args, {
    cwd: root, input, maxBuffer: maximum, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
}
const git = (...args) => run('git', ['--no-replace-objects', ...args]);
const records = buffer => buffer.toString('utf8').split('\0').filter(Boolean);
const escapeRegex = value => value.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
const host = os.hostname();
const account = os.userInfo().username;
const identities = [host, account].filter(value => value.length >= 4 && !/^(root|user|admin|runner|build)$/i.test(value));
const localId = identities.length ? new RegExp('(?<![a-z0-9])(?:' + identities.map(escapeRegex).join('|') + ')(?![a-z0-9])', 'i') : null;
const home = /[a-z]:[\\/]+(?:users|documents and settings)[\\/]+|\/Users\/|\/home\/(?!build\/nonconf\/google3\/)|[\\/]AppData[\\/](?:Local|Roaming)[\\/]|file:\/\/\/[a-z]:/i;
const secrets = /-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----|gh[pousr]_[\w]{30,}|github_pat_[\w]{40,}|(?<![\w-])(?:sk-|AIza)[\w-]{24,}|(?:AKIA|ASIA)[A-Z0-9]{16}|https?:\/\/[^\s/@:]{1,60}:[^\s/@]{4,120}@/;
const privateName = /(?:^|[\\/])(?:\.env(?:\..*)?|\.npmrc|\.netrc|\.git-credentials|id_(?:rsa|ed25519)|local\.properties|google-services\.json|credentials\.json|backups?|attachments?|node_modules|\.gradle|\.expo|\.tmp[^/]*)(?:[\\/]|$)|\.(?:pem|p12|p8|key|jks|keystore|mobileprovision|sqlite\d*(?:-.+)?|db(?:-.+)?|bak|csv|xlsx?|log|zip|aab|apk|har|hprof|dmp|map)$/i;

function checkEmail(value, name) {
  for (const match of value.matchAll(/(?<![\w.+-])[\w.+-]{1,64}@[\w-]+(?:\.[\w-]+)+/g)) {
    const addr = match[0];
    if (addr.endsWith('.invalid') || addr.endsWith('@users.noreply.github.com')) continue;
    if (name === 'mobile/scripts/verify_props.mjs' && addr === 'test' + '@x.com') continue;
    if (name === 'THIRD_PARTY_NOTICES.txt' && addr === 'alexander' + '@madyankin.name') continue;
    fail('unreviewed email');
  }
}
function scan(value, text = false, name = '') {
  if (home.test(value) || localId?.test(value)) fail('local identity or home path');
  // Only these two invalid endpoint and key fixtures belong to the model rejection test.
  if (name === 'mobile/scripts/verify_model.cjs') {
    value = value.replaceAll('http://127.0.0.1:8765' + '@evil.invalid', '').replaceAll('mock-secret-881', '');
  }
  if (secrets.test(value)) fail('credential or private key');
  if (/(?:api[_-]?key|secret|password|access[_-]?token)["']?\s*[:=]\s*["'][\w.+/-]{12,}["']/i.test(value)) fail('credential literal');
  if (!text) return;
  if (/(?:^|[^\w])1[3-9]\d{9}(?!\w)|(?<!\w)\d{6}(?:19|20)\d{2}[01]\d[0-3]\d{4}[\dxX](?!\w)/.test(value)) fail('phone or ID number');
  if (value.includes('@')) checkEmail(value, name);
}
function scanBytes(data, name = '') {
  const text = !data.includes(0);
  const value = data.toString(text ? 'utf8' : 'latin1');
  scan(value, text, name);
  if (!text) {
    const unicode = data[0] === 255 && data[1] === 254 || /^(?:[\x20-\x7e]\0){4}/.test(value);
    scan(data.toString('utf16le'), unicode, name);
    scan(data.subarray(1).toString('utf16le'));
    for (const match of value.matchAll(/(?:^|[\0\r\n '"<])([\w.+-]{1,64}@[a-z0-9][a-z0-9.-]{1,80}\.[a-z]{2,10}|1[3-9]\d{9})(?=[\0\r\n '">]|$)/gi)) {
      scan(match[1], true, name);
    }
  }
  if (/^(?:\xff\xd8|\x89PNG|RIFF)/.test(value) &&
      /Exif\0\0|GPSLatitude|(?:eXIf|EXIF|iTXt|tEXt|XMP )/.test(value) &&
      // The original Expo icon has a reviewed XMP block with pixel and orientation fields.
      !(name === 'mobile/assets/icon.png' && digest(data) === '119462bb78eb240a65c869fc067ee599639b3cb5a41953f25c07b17d2a8c7e0f')) fail('image metadata needs review');
  if (text && value.includes('base64,')) {
    for (const match of value.matchAll(/data:[\w+./-]+;base64,([a-z0-9+/=]+)/gi)) {
      scanBytes(Buffer.from(match[1], 'base64'));
    }
  }
}
function checkFile(name, data) {
  scan(name, true);
  if (privateName.test(name) || name.includes('\uFFFD')) fail('private, generated or invalid path');
  scanBytes(data, name);
}
// Batch reads use Git's object sizes, including for binary data. Never substitute the working copy.
function objects(ids, inspect) {
  if (!ids.length) return;
  const out = run('git', ['--no-replace-objects', 'cat-file', '--batch'], ids.join('\n') + '\n');
  let offset = 0;
  for (const id of ids) {
    const end = out.indexOf(10, offset);
    const [actual, kind, size] = out.toString('ascii', offset, end).split(' ');
    offset = end + 1;
    if (id !== actual || !/^\d+$/.test(size) || offset + Number(size) >= out.length) fail('unreadable Git object');
    inspect(id, kind, out.subarray(offset, offset + Number(size)));
    offset += Number(size) + 1;
  }
}
function snapshot(rev) {
  const files = new Map(), byId = new Map();
  for (const row of records(rev ? git('ls-tree', '-rz', rev) : git('ls-files', '--stage', '-z'))) {
    const tab = row.indexOf('\t');
    const [mode, second, third] = row.slice(0, tab).split(' ');
    if (!/^100(644|755)$/.test(mode) || (!rev && third !== '0')) fail('link, submodule or unresolved merge');
    const id = rev ? third : second;
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(row.slice(tab + 1));
  }
  objects([...byId.keys()], (id, kind, data) => {
    if (kind !== 'blob') fail('unexpected Git object');
    for (const name of byId.get(id)) files.set(name, data);
  });
  return files;
}
function worktree() {
  const files = new Map();
  const deleted = new Set(records(git('ls-files', '-z', '--deleted')));
  for (const name of records(git('ls-files', '-z', '--cached', '--others', '--exclude-standard'))) {
    if (deleted.has(name)) continue;
    files.set(name, read(path.join(root, name)));
  }
  return files;
}

// Follow local imports from the native entry, keeping test and web fixtures outside the APK.
function androidSources(files) {
  const ts = require('typescript');
  const queue = ['mobile/index.ts'];
  const visited = new Set();
  const extensions = ['.android.ts', '.android.tsx', '.native.ts', '.native.tsx', '.ts', '.tsx', '.js', ''];
  while (queue.length) {
    const file = queue.pop();
    if (visited.has(file)) continue;
    visited.add(file);
    if (/^mobile\/(?:scripts\/|preview\/|src\/(?:yearlab\/|YearLab\.|utils\/demoLedger\.|day\/(?:sample|preview)\.))/i.test(file)) {
      fail('Android depends on demo or test code');
    }
    if (!/\.[jt]sx?$/.test(file)) continue;
    checkBundle(files.get(file));
    const source = files.get(file).toString('utf8');
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      if (!fileName.startsWith('.')) continue;
      const base = path.posix.join(path.posix.dirname(file), fileName);
      const candidates = [base, base + '/index'].flatMap(p => extensions.map(ext => p + ext));
      const resolved = candidates.find(p => files.has(p));
      if (!resolved) fail('unresolved local Android dependency');
      queue.push(resolved);
    }
  }
  for (const entry of ['mobile/App.tsx', 'mobile/src/db/index.ts', 'mobile/src/pages/HomeScreen.tsx']) {
    if (!visited.has(entry)) fail('Android entry graph incomplete');
  }
}

function audit(files) {
  let index = 0;
  for (const [name, data] of files) {
    context = 'item ' + (++index);
    checkFile(name, data);
  }
  context = 'Android graph';
  androidSources(files);
  context = 'attribution';
  const text = name => normalized(files.get(name));
  const notices = text('THIRD_PARTY_NOTICES.txt');
  const dependencies = JSON.parse(text('mobile/package.json')).dependencies;
  const lock = JSON.parse(text('mobile/package-lock.json')).packages;
  for (const dep of Object.keys(dependencies)) {
    const version = lock['node_modules/' + dep].version;
    if (!new RegExp('(?:^|\\s)' + escapeRegex(dep + ' ' + version) + '(?:$|\\s)').test(notices) || dependencies[dep] !== lock[''].dependencies[dep]) fail('dependency or attribution drift');
  }
  if (!text('LICENSE').includes('MIT License') || !text('mobile/LICENSE').includes('650 Industries')) fail('license missing');
  for (const name of labels) {
    const original = text(speech + name);
    if (!original || !notices.includes(original)) fail('missing upstream speech notice');
  }
  for (const page of ['README.md', 'docs/index.html']) {
    for (const marker of ['mili-tts', 'chibi_tts_flutter', 'CMUdict', 'THIRD_PARTY_NOTICES.txt']) {
      if (!text(page).includes(marker)) fail('public attribution missing');
    }
  }
}
function metadata(data) {
  const content = data.toString('utf8');
  scan(content, true);
  for (const line of content.split('\n')) {
    if (/^(?:author|committer|tagger) /.test(line) && !/<[\w.+-]+@(?:users\.noreply\.github\.com|example\.invalid|localhost)> \d+ [+-]\d{4}$/.test(line)) fail('private Git email');
  }
}
function outgoing(tip, base) {
  if (![tip, base].every(sha => /^[a-f0-9]{40,64}$/.test(sha))) fail('invalid Git reference');
  if (/^0+$/.test(tip)) return;
  const commit = git('rev-parse', '--verify', tip + '^{commit}').toString().trim();
  if (tip !== commit) objects([tip], (_, kind, data) => { if (kind !== 'tag') fail('invalid tag'); metadata(data); });
  const args = /^0+$/.test(base) ? ['--not', '--remotes=origin'] : ['^' + base];
  const commits = git('rev-list', commit, ...args).toString().trim().split('\n').filter(Boolean);
  objects(commits, (_, kind, data) => { if (kind !== 'commit') fail('invalid history'); metadata(data); });
  for (const id of new Set([...commits, commit])) {
    const files = snapshot(id);
    if (id === commit) audit(files);
    else for (const [name, data] of files) checkFile(name, data);
  }
}

function checkBundle(data) {
  const fixtures = ['Item demo as of Dec 26', 'Café card practice', '独立物件示例', 'Metro to Old Town', 'A classic on the big screen', 'One year of sample data',
    'Explore a sample ledger', 'Explore 1,421 fictional entries', 'Try a fictional Saturday',
    '老影院的重映场', '问账 · 小禾的 2025', '本月支出一千二百零八元三角', '示例汇率超出范围',
    '校园咖啡店', '午餐花了32元', '实付金额：18.50', 'CNY 18.50', '例如 30.00', 'e.g. 30.00',
    '如 1200', 'e.g. 1200', '攒 5000 块', 'Try saving ¥5,000', '房租 3000'];
  for (const item of fixtures) {
    if (data.includes(item) || data.includes(Buffer.from(item, 'utf16le'))) fail('demo in Android bundle');
  }
}
function apk(file, files) {
  // Use libarchive's tar (Windows tar or bsdtar). No archive paths are written to disk.
  const tar = process.platform === 'win32' ? 'tar.exe' : 'bsdtar';
  const names = run(tar, ['-tf', file]).toString().trimEnd().split(/\r?\n/);
  const info = run(tar, ['-tvf', file]).toString().trimEnd().split(/\r?\n/);
  if (info.length !== names.length) fail('APK listing mismatch');
  if (new Set(names).size !== names.length || !names.includes('AndroidManifest.xml') ||
      !names.includes('assets/index.android.bundle')) fail('invalid APK entries');
  scan(read(file).toString('latin1'));
  const contents = run(tar, ['-xOf', file]);
  let offset = 0;
  for (const [i, name] of names.entries()) {
    const size = /^-\S+\s+\d+\s+\S+\s+\S+\s+(\d+)\s/.exec(info[i]);
    if (!size || !info[i].endsWith(' ' + name) || name.includes('..') || name.startsWith('/')) fail('invalid APK listing');
    const data = contents.subarray(offset, offset + Number(size[1]));
    offset += Number(size[1]);
    context = 'APK entry ' + (i + 1);
    checkFile(name, data);
    if (name === 'assets/index.android.bundle') checkBundle(data);
    for (const label of labels) {
      if (name === 'assets/mili/' + label && !data.equals(files.get(speech + label))) fail('APK speech notice mismatch');
    }
  }
  if (offset !== contents.length || labels.some(n => !names.includes('assets/mili/' + n))) fail('incomplete APK');
  context = 'release';
}

function release(files) {
  const version = JSON.parse(files.get('mobile/app.json')).expo.version;
  if (!/^\d+\.\d+\.\d+$/.test(version)) fail('invalid version');
  for (const file of ['mobile/package.json', 'mobile/package-lock.json']) {
    if (JSON.parse(files.get(file)).version !== version) fail('inconsistent version');
  }
  for (const file of ['mobile/src/pages/SettingsScreen.tsx', 'mobile/preview/page.html', 'mobile/preview/main.jsx', 'docs/try.html']) {
    if (!files.get(file).includes(version)) fail('stale app or preview');
  }
  const prefix = 'taizhang-' + version;
  const required = ['LICENSE', 'THIRD_PARTY_NOTICES.txt', prefix + '-universal.apk'];
  const dir = path.join(root, '发布', version, 'GitHub');
  if (fs.lstatSync(dir).isSymbolicLink()) fail('release directory is a link');
  const expected = new Set(required);
  const actual = fs.readdirSync(dir);
  if (actual.length !== expected.size + 1 || actual.some(n => n !== 'SHA256SUMS.txt' && !expected.has(n))) fail('unexpected release files');
  const manifest = normalized(read(path.join(dir, 'SHA256SUMS.txt')));
  for (const line of manifest.split('\n')) {
    const match = /^([0-9a-f]{64})  ([\w.-]+)$/.exec(line);
    if (!match || !expected.delete(match[2])) fail('unexpected or duplicate manifest entry');
    const [, hash, name] = match;
    const file = path.join(dir, name);
    const data = read(file);
    if (hash !== digest(data)) fail('release hash mismatch');
    if (name.endsWith('.apk')) apk(file, files);
    else if (!data.equals(files.get(name))) fail('release differs from site or license');
  }
  if (expected.size) fail('incomplete checksum manifest');
  for (const page of ['README.md', 'docs/index.html']) {
    for (const name of [prefix + '-universal.apk', 'SHA256SUMS.txt']) {
      if (!files.get(page).includes('https://github.com/corker42/ledger/releases/download/v' + version + '/' + name)) fail('missing download link');
    }
  }
}

let context = 'repository';
function main(mode) {
  if (mode === 'worktree') audit(worktree());
  else if (mode === 'staged') audit(snapshot());
  else if (mode === 'push') {
    const refs = fs.readFileSync(0, 'utf8').trim();
    for (const line of refs ? refs.split(/\r?\n/) : []) {
      const [source, tip, target, base] = line.split(' ');
      scan(source, true); scan(target, true);
      outgoing(tip, base);
    }
  } else if (mode === 'release') {
    if (git('status', '--porcelain').length) fail('commit and review all changes before release');
    const files = snapshot('HEAD');
    audit(files);
    context = 'release';
    release(files);
  } else fail('unknown mode');
  console.log('Public checks passed. Still review images, attribution, metadata and release notes manually.');
}
if (require.main === module) {
  try { main(process.argv[2] || 'worktree'); }
  catch (e) {
    console.error('Public check blocked at ' + context + ': ' +
      (e instanceof Blocked ? e.message : 'missing, unreadable or invalid input'));
    process.exitCode = 1;
  }
}
module.exports = { scanBytes, checkFile, checkBundle, metadata, audit, snapshot, apk, release, outgoing };
