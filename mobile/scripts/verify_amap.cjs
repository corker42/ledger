// 离线检查协议与数据边界。所有请求由本进程截获，无真实 Key 和远端请求。
const assert = require('node:assert/strict');
const { load } = require('./verify_plans.cjs');
const { placeTerm, searchUri, markerUri, findPlaces } = load('utils/amap');

async function test() {
  const key = 'Z'.repeat(32);
  for (const unsafe of ['未填地点', '运营商 App', '手机银行', '120.123456,30.15555', key, '商场|其他', '']) {
    assert.equal(placeTerm(unsafe), '');
    assert.throws(() => searchUri(unsafe, '餐饮'));
  }
  assert.equal(placeTerm('杭州 · 金鸡路'), '杭州 金鸡路');
  const uri = new URL(searchUri('杭州 · A&B 站 #5', '地铁站'));
  assert.equal(uri.origin + uri.pathname, 'https://uri.amap.com/search');
  assert.equal(uri.searchParams.get('keyword'), '杭州 A&B 站 #5 附近 地铁站');
  assert.deepEqual([...uri.searchParams.keys()], ['keyword', 'view', 'src', 'callnative']);
  assert.throws(() => markerUri({ name: '无坐标', location: '181.4,30' }));
  const controller = new AbortController();
  const queries = [];
  const point = { name: '测试站', address: [], cityname: '杭州', location: '120.123456,30.15555' };
  const ok = pois => ({ status: '1', infocode: '10000', pois });
  let body = ok([null, { name: '无地点' }, { location: '0,-132', name: '越界' }, point]);
  global.fetch = async (url, options) => {
    queries.push(new URL(url));
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return { ok: true, json: async () => body };
  };
  const call = (query, secret = key) => findPlaces(secret, query, controller.signal);
  await assert.rejects(call({ place: '杭州' }, 'abc'), /Key/);
  await assert.rejects(call({ center: '200,0', topic: '地铁站' }), /重新选择/);
  await assert.rejects(call({ place: ' ' }), /简短/);
  assert.equal(queries.length, 0);
  const anchors = await call({ place: '杭州 · 江陵路', amount: 12345, note: '不应发送' });
  assert.equal(anchors.length, 1);
  assert.equal(anchors[0].name, '测试站');
  assert.equal(anchors[0].address, '杭州');
  assert.equal(anchors[0].meters, undefined);
  const first = queries[0];
  assert.equal(first.origin + first.pathname, 'https://restapi.amap.com/v5/place/text');
  assert.deepEqual(Object.fromEntries(first.searchParams), { keywords: '杭州 江陵路', page_size: '5', key });
  body = ok([{ ...point, name: '测试餐厅 & 1', location: '120.123456,30.15655' }]);
  const results = await call({ center: anchors[0].location, topic: '餐饮' });
  assert.equal(results[0].meters, 111);
  const second = queries[1];
  assert.equal(second.origin + second.pathname, 'https://restapi.amap.com/v5/place/around');
  assert.deepEqual(Object.fromEntries(second.searchParams),
    { location: point.location, keywords: '餐饮', page_size: '5', key, radius: '1000', sortrule: 'distance' });
  const marker = new URL(markerUri(results[0]));
  assert.equal(marker.origin + marker.pathname, 'https://uri.amap.com/marker');
  assert.equal(marker.searchParams.get('name'), '测试餐厅 & 1');
  assert.equal(marker.searchParams.get('position'), '120.123456,30.15655');
  assert.equal(marker.href.includes(key), false);
  const q = { place: '杭州' };
  body = ok([]);
  assert.deepEqual(await call(q), []);
  body = ok([{ name: '坏坐标', location: '0,1&other=1' }]);
  await assert.rejects(call(q), /不完整/);
  body = { status: '0', infocode: '10001', info: key };
  await assert.rejects(call(q), error => error.message.includes('10001') && !error.message.includes(key));
  global.fetch = async url => { throw new Error(url); };
  await assert.rejects(call(q), error => !error.message.includes(key) && error.message.includes('网络'));
  global.fetch = (url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error(url)));
  });
  const pending = call(q);
  controller.abort();
  await assert.rejects(pending, /已取消/);
  await assert.rejects(call(q), /已取消/);
  console.log('高德离线测试通过 · URI、文本与周边查询、隐私边界、坏数据、失败和取消。未联网。');
}

const original = global.fetch;
test().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { global.fetch = original; });
