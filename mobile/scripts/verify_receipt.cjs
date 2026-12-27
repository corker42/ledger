// node scripts/verify_receipt.cjs — exercise production parsing and the picker lifecycle in memory.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const ts = require('typescript');

function load(file, mocks = {}) {
  const filename = resolve(__dirname, '../src', file);
  const js = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  }).outputText;
  const out = {};
  new Function('exports', 'require', js)(out, id => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith('.')) return load(resolve(dirname(filename), id + '.ts'), mocks);
    if (id === 'date-fns' || id === 'react/jsx-runtime') return require(id);
    throw new Error('Unexpected dependency ' + id);
  });
  return out;
}

const { paymentDraft } = load('utils/capture.ts');
const { draftFromText } = load('utils/quickDraft.ts');
function checkAmount(text, expected) {
  for (const parse of [paymentDraft, draftFromText]) {
    assert.equal(parse(text).amount, expected, parse.name + ' ' + JSON.stringify(text));
  }
}

test('validate decimal separators before converting to cents', () => {
  for (const amount of ['18,50', '１８，５０', '￥18.50', '18.5元']) {
    checkAmount('实付金额：' + amount, 1850);
  }
  checkAmount('实付：¥1,234.56', 123456);
  checkAmount('价税合计（小写）：￥1，234.56', 123456);
  for (const amount of ['1,2.34', '18,5', '12,345', '1,23,4', '1.234,56', '1 8.50', '18..50', '18.505']) {
    checkAmount('实付金额：' + amount, null);
  }
});

test('explicit paid amount wins over gross totals, independent of order and line breaks', () => {
  const order = '订单金额：25.00\n优惠：6.50';
  for (const label of ['实付', '实付金额', '实际付款', '实际支付', '付款金额', '支付金额', '本次实付', '用户实付', '已付金额']) {
    checkAmount(order + '\n' + label + '：18.50', 1850);
    checkAmount(label + '\n￥18.50\n' + order, 1850);
  }
  checkAmount('订单金额：25\n实 付 金 额：１８．５０', 1850);
  checkAmount('订单金额：25.00\n实\n付金额：18.50', 1850);
  checkAmount('订单\n金额：25.00\n实付\n金额：18.50', 1850);
  checkAmount('合计：25.00\n实付：18.50\n实付金额：18.50', 1850);
  checkAmount('取餐号：1234\n实付金额：18.50', 1850);
});

test('never fall back to gross or discounted values when payment is uncertain', () => {
  for (const text of [
    '订单金额：25.00\n优惠：6.50\n¥18.50', '优惠\n￥6.50', '订单金额：25\n已优惠：6.50',
    '订单金额：25.00', '订单金额：25.00\n实仆金额：18.50', '订单金额：25.00\n¥18.50',
    '订单\n金额：25.00', '订 单\r\n金 额\n￥25.00', '优惠\n金额：6.50',
    '实付：18.50\n实付金额：19.50', '实付：18.50\n支付金额：19.50\n订单金额：25.00',
    '实付金额：0.00\n¥20.00', '实付：\n订单金额：25', '订单金额：25\n实付金额：18.OO',
    '订单金额：25\n实付金额：18,5', '实付：18.50\n实付：无法读取', '¥122\n¥1',
  ]) checkAmount(text, null);
});

test('receipt identifiers and quantities cannot enter the one-line shortcut', () => {
  for (const text of [
    '取餐码 1234', '取餐号：A018', '取 餐 号 ０１２３', '取餐号码 1234', '排队号：34',
    '取餐 1234', '取餐 No. 1234', '取餐：A018', '交易ID:123456', '立省 6.5',
    '交易流水号：123456', '流水号 3456', '验证码：9876', '订单号 9988776655', '优惠 6.50',
    '商户名称：便利店123', '地铁2号线', '午餐30晚餐50', '咖啡2杯',
  ]) checkAmount(text, null);
  assert.equal(draftFromText('昨天午餐花了32.58元', '2025-03-01').amount, 3258);
  assert.equal(draftFromText('咖啡18').amount, 1800);
  assert.equal(draftFromText('扫码支付午餐18元').amount, 1800);
  assert.equal(draftFromText('数码配件花了32元').amount, 3200);
  assert.equal(paymentDraft('实付金额：6905', 'image').amount, null, 'possible lost decimal');
  assert.equal(paymentDraft('实付金额：69.05', 'image').amount, 6905);
  assert.equal(draftFromText('实付金额：18').amount, 1800);
});

test('a missing merchant must not consume the next field, and payment time wins', () => {
  assert.equal(paymentDraft('支付时间：12').when, null);
  assert.equal(paymentDraft('交易时间：2026').when, null);
  assert.equal(paymentDraft('交易时间：2026-12-11 23:57\n付款时间：\n2026-12-12 00:01').when.date, '2026-12-12');
  assert.equal(paymentDraft('商户名称：\n实付金额：18.50').merchant, '');
  assert.equal(paymentDraft('商户名称：\n18.50').merchant, '');
  assert.equal(paymentDraft('商户名称：\n订单号 12345').merchant, '');
  assert.equal(paymentDraft('商户名称：\n实付：18.50\n商品说明：拿铁').merchant, '拿铁');
  assert.deepEqual(draftFromText('下单时间：2026-12-11 23:57\n支付时间：2026-12-12 00:01\n商戶名称：校园咖啡店\n实付金额：18.50'),
    {amount:1850, merchant:'校园咖啡店', when:{date:'2026-12-12',time:'00:01'}});
  assert.deepEqual(paymentDraft('商户名称\n校园咖啡店\n交易时间：2026/12/12 12:36\n实付金额\n18.50'),
    {amount:1850, merchant:'校园咖啡店', when:{date:'2026-12-12',time:'12:36'}});
});

// Use the actual button handlers, replacing only hooks, platform pickers and the native bridge.
function picker() {
  let cleanup, reply, canceled = false, calls = 0;
  const events = [];
  const react = {
    useRef: current => ({current}),
    useState: initial => [initial, () => {}],
    useEffect: effect => { cleanup = effect(); },
  };
  const { ReadReceipt } = load('components/ReadReceipt.tsx', {
    react, 'react-native': {View:'View', Text:'Text'}, './ui': {Chip:'Chip'},
    '../store/AppContext': {usePalette: () => ({})},
    'expo-file-system': {Paths:{cache:{uri:'file:///cache/'}}},
    'expo-document-picker': {getDocumentAsync: async () => ({canceled, assets:[{uri:'content://test'}]})},
    'expo-image-picker': {requestCameraPermissionsAsync: async () => ({granted:false})},
    './WidgetEntryService': {entryService:{scanReceipt: async () => { calls++; return reply(); }}},
  });
  const tree = ReadReceipt({onText: (text, image) => events.push({text, image})});
  function press(label) {
    const chips = tree.props.children[0].props.children;
    return chips.find(c => c.props.label === label).props.onPress();
  }
  return {
    scan: fn => { reply = fn; return press('截图'); },
    cancel: () => { canceled = true; return press('截图'); },
    camera: () => press('拍小票'), close: () => cleanup(),
    events, last: () => events.at(-1), calls: () => calls,
  };
}

test('new scan invalidates the old preview immediately, including blank, error and cancel paths', async () => {
  const a = '商户名称：甲店\n实付金额：18.50';
  const ui = picker();
  for (const action of [
    () => ui.scan(() => '   '), () => ui.scan(() => { throw Error('failed'); }),
    () => ui.camera(), () => ui.cancel(),
  ]) {
    await ui.scan(() => a);
    assert.deepEqual(ui.last(), {text:a, image:true});
    const request = action();
    assert.equal(ui.last().text, null, 'pending state must clear every previous field');
    await request;
    assert.equal(ui.last().text, '');
  }
});

test('double taps do not start a second read and a closed sheet ignores late results', async () => {
  const ui = picker();
  const pending = Promise.withResolvers();
  const scan = ui.scan(() => pending.promise);
  await Promise.resolve();
  await ui.scan(() => 'duplicate');
  assert.equal(ui.calls(), 1);
  const count = ui.events.length;
  ui.close();
  pending.resolve('late result');
  await scan;
  assert.equal(ui.events.length, count);
});
