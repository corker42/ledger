// 使用真实的查询校验和 OpenUI 解析器。只替换 HTTP 传输层，不访问外部服务。
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const ts = require('typescript');
const cache = new Map();
function load(path) {
  if (cache.has(path)) return cache.get(path);
  const exports = {};
  const {outputText} = ts.transpileModule(readFileSync(path + '.ts', 'utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022},
  });
  new Function('exports','require',outputText)(exports, id=>id.startsWith('.')
    ? load(resolve(dirname(path),id)) : require(id));
  cache.set(path,exports);
  return exports;
}
const source = file=>load(resolve(__dirname,'../src',file));
const {createModel, normalizeConfig, ModelError, exampleText, probeText} = source('utils/model');
const {ask,checkPlan} = source('utils/explore');
const {compose} = source('utils/answer');
const {entries} = source('yearlab/scenario').makeYear();
const month = '2025-12';
const config = {baseUrl:'https://example.invalid/v1',model:'sample/ledger',apiKey:'mock-secret-881'};
const local = {baseUrl:'http://127.0.0.1:18764/v1',model:'local',apiKey:''};
const selection = Object.freeze({lens:'category',place:'私有地点',category:'私有分类',exactCategory:true});
const vocabulary = [
  {place:'杭州 · 江陵路',category:'午餐',ancestors:['餐饮']},
  {place:'私有地点',category:'私有分类',ancestors:['私人父类']},
];
const input = {text:'那上个月呢',month,selection,vocabulary,
  rows:[{amount:79351234,note:'隐私备注'}],ledgerName:'私有账本',history:['旧问句']};
const keep = {lens:'keep',month:'2025-11',place:'',category:''};
const plan = {lens:'drivers',month,place:'江陵路',category:'午餐'};
const drivers = {...input,text:exampleText,selection:{lens:'place'}};
const raw = text=>({status:200,text:async()=>text});
const reply = (value, reason='stop')=>raw(JSON.stringify({choices:[{finish_reason:reason,
  message:{content:typeof value==='string'?value:JSON.stringify(value)}}]}));
const call = (transport, question=input, settings=config, deadline, signal=new AbortController().signal)=>
  createModel(settings, transport, deadline).interpret(question,signal);

function checkConfiguration() {
  assert.deepEqual(normalizeConfig({...config,baseUrl:'  https://example.invalid/v1/chat/completions/  '}),config);
  assert.deepEqual(normalizeConfig(local),local);
  for (const baseUrl of ['http://example.invalid','http://localhost:9000','http://127.0.0.2:1234',
    'http://127.0.0.1.evil.invalid:9999','http://127.0.0.1:8765@evil.invalid','http://10.0.2.2:9100',
    'https://user@example.invalid','https://example.invalid/v1?token=value','https://example.invalid/#path',
    'https://example.invalid/../x','https://example.invalid:65536','https://example.invalid:0',
    'https://example.invalid/%2e%2e/v1','https://api.deepseek.com']) {
    assert.throws(()=>normalizeConfig({...local,baseUrl}),ModelError);
  }
  assert.throws(()=>normalizeConfig({...local,apiKey:config.apiKey}),ModelError);
  for(const override of [{model:' '},{model:'a b'},{apiKey:'a\r\nx: extra'},{apiKey:'a'.repeat(513)}]){
    assert.throws(()=>normalizeConfig({...config,...override}),ModelError);
  }
}

async function checkRequests() {
  const calls=[];
  const record = value=>async(url,options)=>{calls.push({url,options});return reply(value);};
  const previous=await call(record(keep));
  assert.deepEqual(previous,{month:'2025-11',selection});
  const {url,options}=calls[0];
  assert.equal(url,config.baseUrl+'/chat/completions');
  assert.equal(options.method,'POST');
  assert.equal(options.credentials,'omit');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer '+config.apiKey);
  assert.equal(options.headers['Content-Type'],'application/json');
  assert.doesNotMatch(options.body,/私有|私人|隐私备注|79351234|旧问句|mock-secret-881/);
  const body=JSON.parse(options.body);
  assert.equal(body.model,config.model);
  assert.equal(body.stream,false);
  assert.deepEqual(body.messages.map(m=>m.role),['system','user']);
  assert.deepEqual(JSON.parse(body.messages[1].content),{month,view:'category',question:input.text});
  const result=await call(record('```json\n'+JSON.stringify(plan)+'\n```'),drivers,local);
  assert.equal(calls[1].url,local.baseUrl+'/chat/completions');
  assert.equal(Object.hasOwn(calls[1].options.headers,'Authorization'),false);
  assert.deepEqual(result,{selection:{lens:'drivers',place:'杭州 · 江陵路',category:'午餐'},month});
  const expenses = m=>entries.filter(e=>e.type==='expense' && e.date.startsWith(m));
  const view=compose({month,rows:expenses(month),previous:expenses('2025-11'),budget:null},result.selection);
  const effects=view.blocks.find(b=>b.typeName==='Drivers').props;
  assert.deepEqual([effects.beforeCount,effects.count,effects.countEffect,effects.meanEffect],[9,19,23000,319]);
  assert.deepEqual(await call(record(keep),{...input,...result}),{...result,month:'2025-11'});
  const budget={lens:'budget',month,place:'',category:''};
  assert.deepEqual(await call(record(budget),{...input,text:probeText}),{month,selection:{lens:'budget'}});
  const sent=calls.length;
  for(const text of [' ', '问'.repeat(121)]){
    await assert.rejects(call(record(keep),{...input,text}),ModelError);
  }
  const aborted=new AbortController();
  aborted.abort();
  await assert.rejects(call(record(keep),input,config,100,aborted.signal),ModelError);
  assert.equal(calls.length,sent);
}

async function checkValidation() {
  const verify=(candidate,text=exampleText,words=vocabulary)=>checkPlan(candidate,text,selection,words,month);
  assert.deepEqual(ask(exampleText,{lens:'place'},vocabulary,month),
    {month,selection:{lens:'drivers',place:'杭州 · 江陵路',category:'午餐'}});
  const multi=[...vocabulary,{place:'杭州 · 金鸡路站',category:'晚餐'}];
  for (const text of ['2025-06-18花了多少','6/18消费','6月18花了多少','江陵路和金鸡路站一共花了多少','午餐和晚餐开销']) {
    assert.equal(verify({...plan,place:'',category:'',month:text.includes('06')?'2025-06':month},text,multi),null,text);
    assert.equal(ask(text,selection,multi,month),null,text);
  }
  for(const candidate of [{...plan,place:'私有地点'},{...plan,category:'私有分类'},
    {...plan,month:'2025-08'},{...plan,month:'2025-13'},{...plan,lens:'budget'}]){
    assert.equal(verify(candidate),null);
    await assert.rejects(call(async()=>reply(candidate),drivers),ModelError);
  }
  assert.equal(verify(plan,exampleText,[...vocabulary,{place:'另一市 · 江陵路',category:'午餐'}]),null);
  const empty={...plan,place:'',category:''};
  for(const text of ['只看未知分类','陌生路消费情况','删除之前的账单','新增支出','修改支出',
    '昨天消费多少','季度支出','2025年11月与2025年12月','收入变化']){
    assert.equal(verify(empty,text),null,text);
  }
  // 模型漏填的条件也必须以本地识别结果为准，不能扩大成全账本。
  assert.deepEqual(verify(empty),{month,selection:{lens:'drivers',place:'杭州 · 江陵路',category:'午餐'}});
  const hostile=[raw('not JSON'),raw(' '.repeat(65537)),raw('{"choices":[]}'),
    reply(plan,'length'),reply('x'.repeat(1025)),reply('not JSON'),reply('null'),reply([]),
    reply({...plan,lens:'unsupported'}),reply({...plan,lens:'delete'}),reply({...plan,month:202512}),
    reply({...plan,sql:'DELETE FROM transactions'}),reply({...plan,amount:4800}),
    reply({...plan,place:' '}),reply({...plan,place:'江陵路";DROP TABLE ledger'}),
    reply({...plan,category:{name:'午餐'}}),reply({...plan,category:'长'.repeat(121)}),
    reply(JSON.stringify(plan).replace('{','{"__proto__":{"lens":"edit"},'))];
  for(const bad of hostile) await assert.rejects(call(async()=>bad,drivers),ModelError);
}

async function checkFailures() {
  const safe=pattern=>error=>error instanceof ModelError && pattern.test(error.message)
    && !error.message.includes(config.apiKey) && !error.message.includes('隐私备注');
  let readErrors=0;
  for(const [status,message] of [[302,/不可用/],[400,/核对/],[401,/鉴权/],[402,/额度/],[403,/鉴权/],
    [404,/核对/],[422,/核对/],[429,/限流/],[503,/不可用/]]){
    await assert.rejects(call(async()=>({status,text:async()=>{readErrors++;return config.apiKey;}})),safe(message));
  }
  assert.equal(readErrors,0);
  const fault=async()=>{throw new Error(config.apiKey+' 隐私备注');};
  await assert.rejects(call(fault),safe(/网络/));
  await assert.rejects(call(async()=>({status:200,text:fault})),safe(/网络/));
  await assert.rejects(call(async()=>reply(config.apiKey)),safe(/范围/));
  const stalled=(_,options)=>new Promise((resolve,reject)=>{
    options.signal.addEventListener('abort',()=>reject(new Error(config.apiKey)),{once:true});
  });
  await assert.rejects(call(stalled,input,config,15),safe(/超时/));
  const controller=new AbortController();
  const waiting=call(stalled,input,config,500,controller.signal);
  controller.abort();
  await assert.rejects(waiting,safe(/取消/));
  // 传输层若在取消后才送达数据，旧响应也不能覆盖正在查看的月份。
  const late=new AbortController();
  const pending=call(async()=>reply(keep),input,config,500,late.signal);
  late.abort();
  await assert.rejects(pending,safe(/取消/));
}

async function test() {
  checkConfiguration();
  await checkRequests();
  await checkValidation();
  await checkFailures();
  console.log('模型接口离线验证通过。覆盖请求隐私、地址与密钥、跨月追问、笔数与均额、无效响应、超时与取消。');
}
const guard=setTimeout(()=>{console.error('模型验证未按时完成');process.exit(1);},10000);
test().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>clearTimeout(guard));
