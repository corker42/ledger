// Use the real press handler and cleanup with a controlled bridge and deferred voice preferences.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const app={language:'zh',hideAmount:false,ledgerId:1,version:0,palette:{}};
const events=new Map(),calls=[],pending=[],alerts=[];
const delay=()=>{
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
};
let focused=true, owner, cleanup, epoch=0, stops=0;
const storage={getItem(){const read=delay();pending.push(read);return read.promise;}};
const native={
  reserve(){return ++epoch;},
  stop(){++epoch;stops++;},
  play(ticket,id,english,payload){
    const d=delay();
    calls.push({ticket,id,english,lines:JSON.parse(payload),...d});
    return d.promise;
  },
};
const State={currentState:'active',addEventListener(event,listener){
  const listeners=events.get(event)||new Set();
  events.set(event,listeners);listeners.add(listener);
  return {remove:()=>listeners.delete(listener)};
}};
const stubs={
  'react':{
    useRef:()=>owner,useLayoutEffect:fn=>{cleanup=fn();},useSyncExternalStore:(_,get)=>get(),
  },
  'react/jsx-runtime':{jsx:(name,props)=>({name,props}),jsxs:(name,props)=>({name,props})},
  'react-native':{Alert:{alert:(...args)=>alerts.push(args)},AppState:State,Pressable:'button'},
  '@react-navigation/native':{useIsFocused:()=>focused},
  '@react-native-async-storage/async-storage':storage,
  'expo':{requireOptionalNativeModule:()=>native},
  '../i18n':{bookCurrency:()=>'CNY', t:(zh,en)=>app.language==='zh'?zh:en},
  '../store/AppContext':{useApp:()=>app}, '../components/ui':{},
  './lexicon.json':require('../src/speech/lexicon.json'),
};
function load(name,ext='.ts') {
  if(name in stubs) return stubs[name];
  const file=path.resolve(__dirname,'../src/speech',name+ext);
  const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{
    jsx:ts.JsxEmit.ReactJSX, module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,
  }}).outputText;
  const ex={};new Function('require','exports',out)(name=>load(name),ex);return stubs[name]=ex;
}
const {ReadAloud}=load('./ReadAloud.android','.tsx');
const fixture={kind:'summary',metric:'expense',month:'2027-01',value:120830,privateNote:'must not be sent'};
function mount(reading=fixture,voice) {
  owner={current:Symbol()};cleanup=undefined;
  const ui=ReadAloud({reading,voice});
  return {ui,press:ui?.props.onPress,exit:cleanup};
}
async function verify(){
  app.hideAmount=true;assert.equal(mount().ui,null);
  app.hideAmount=false;focused=false;assert.equal(mount().ui,null);focused=true;
  const a=mount();
  assert.equal(calls.length,0,'No autoplay');
  const stale=a.press();await a.press();
  const next=a.press();
  pending[0].resolve('suqing');
  await stale;assert.equal(calls.length,0,'Cancelled selection did not play');
  pending[1].resolve('linxi');await Promise.resolve();await Promise.resolve();
  assert.equal(calls.length,1);assert.equal(calls[0].id,'linxi');
  assert.ok(calls[0].lines.every(line=>line.every(Number.isSafeInteger)));
  const preview=mount({kind:'preview'},'luchuan');
  const playing=preview.press();assert.equal(calls.length,2);
  assert.equal(calls[1].id,'luchuan');assert.equal(calls[1].ticket,epoch);
  calls[0].reject(new Error('late'));await next;
  a.exit();assert.equal(calls[1].ticket,epoch,'Old UI cannot stop new voice');
  assert.equal(alerts.length,0);
  events.get('change').forEach(listener=>listener('background'));
  assert.notEqual(calls[1].ticket,epoch,'Background cancels current output');
  calls[1].resolve(false);await playing;preview.exit();
  const b=mount();
  const navigating=b.press();b.exit();pending.at(-1).resolve('suqing');await navigating;
  assert.equal(calls.length,2,'Leaving during preference load suppresses speech');
  const c=mount({kind:'preview'},'suqing');
  const listen=c.press();
  const old=epoch;events.get('blur').forEach(listener=>listener());
  assert.notEqual(old,epoch,'Blur interrupts');
  calls.at(-1).resolve(false);await listen;c.exit();
  assert.ok([...events.values()].every(set=>set.size===0));
  assert.ok(stops>=4);
  console.log('PASS Speech UI: silent initial render, hidden amounts, stop/restart, switch voices, stale failure, blur, background, navigation.');
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
