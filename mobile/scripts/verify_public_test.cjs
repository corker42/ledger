// Synthetic negative checks. Assemble sensitive-looking strings in memory only.
const assert = require('node:assert/strict');
const { scanBytes, checkFile, metadata, checkBundle } = require('./verify_public.cjs');
const bytes = v => Buffer.from(v);
const email = 'private' + '@mail.test';
const home = ['C:', 'Users', 'synthetic', 'cache'].join('/');
assert.throws(() => checkFile('data/demo.db', bytes('')), /private/);
assert.throws(() => checkFile('note-' + email, bytes('')), /email/);
assert.throws(() => metadata(bytes('Co-authored-by: Tester <' + email + '>')), /email/);
assert.throws(() => scanBytes(bytes('\0' + email + '\0')), /email/);
assert.throws(() => scanBytes(Buffer.from('13' + '5'.repeat(9), 'utf16le')), /phone/);
assert.throws(() => scanBytes(bytes('gh' + 'p_' + 'x'.repeat(36))), /credential/);
assert.throws(() => scanBytes(bytes('password="' + 'x'.repeat(16) + '"')), /credential/);
assert.throws(() => scanBytes(bytes('data:image/png;base64,' + bytes(home).toString('base64'))), /local/);
assert.throws(() => scanBytes(Buffer.from('ff d8 45 78 69 66 00 00'.replaceAll(' ', ''), 'hex')), /metadata/);
for (const encoding of ['utf8', 'utf16le']) {
  assert.throws(() => scanBytes(Buffer.from('\0' + home, encoding)), /local/);
  assert.throws(() => checkBundle(Buffer.from('老影院的重映场', encoding)), /demo/);
  assert.throws(() => checkBundle(Buffer.from('实付金额：18.50', encoding)), /demo/);
  assert.throws(() => checkBundle(Buffer.from('e.g. 1200', encoding)), /demo/);
}
checkFile('mobile/src/app.ts', bytes('const balance = 0;'));
console.log('Privacy checks passed for synthetic paths, keys, identities, metadata and demo records.');
