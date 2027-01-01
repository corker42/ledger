const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');
const src = readFileSync(require.resolve('../src/utils/numberMotion.ts'), 'utf8');
const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const mod = {};
new Function('exports', outputText)(mod);

for (const [a,b,mask] of [
  ['¥5,084.99', '¥5,085.99', '.....5...'],
  ['$5,084.99', '$5,085.99', '.....5...'],
  ['€31.00', '€34.50', '..4.5.'],
  ['-£8.00', '-£9.00', '..9...'],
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
console.log('金额变位核对通过，覆盖四种货币、跨位、分组、小数、负数、相同金额、隐藏和恢复。');

// TimingAnimation builds a JS array for every frame. A translated ARM runtime
// returned values outside [0, 1), which must never become million-frame durations.
const motionSource = readFileSync(require.resolve('../src/components/pet/motion.ts'), 'utf8');
const motionJS = ts.transpileModule(motionSource, {
  compilerOptions: {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
}).outputText;
function motionWithSample(sample) {
  const steps = [], timers = [], motion = {};
  const group = () => ({start() {}, stop() {}});
  const mocks = {
    'react-native': {
      Animated: {sequence:group, parallel:group, timing:(_, step)=>{steps.push(step);return group();}},
      Easing: {inOut: f => f, sin:Math.sin},
    },
    './behavior': {timeOfDay:()=> 'day'},
    './Puppet': {poseValues:()=>({})},
  };
  const schedule = (action,delay) => {timers.push({action,delay});return timers.length;};
  new Function('exports','require','Math','setTimeout','clearTimeout',motionJS)(
    motion,id=>mocks[id],{random:()=>sample},schedule,()=>{});
  const stop = motion.createMotion({tempo:1.08,lag:120}).start();
  timers[0].action();
  stop();
  assert.ok(steps.length>2 && timers.length===2);
  for(const {duration,toValue} of steps) {
    assert.ok(duration>0 && duration<5000, 'Invalid animation duration '+duration);
    assert.ok(Math.abs(toValue)<=1, 'Invalid animation target '+toValue);
  }
  for(const {delay} of timers) assert.ok(delay>0 && delay<10000);
  return steps[0].duration;
}
for (const sample of [0,0.3,0.99999]) assert.equal(motionWithSample(sample),1.08*(1250+sample*415));
for (const sample of [-1,1,15736692437321232000,NaN,Infinity]) motionWithSample(sample);
console.log('Companion timings OK for ordinary and out-of-range values.');

const lights = {};
const lightSource = readFileSync(require.resolve('../src/utils/lightLevel.ts'), 'utf8');
new Function('exports', ts.transpileModule(lightSource, {
  compilerOptions: {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
}).outputText)(lights);
for (const [spent, percent, tone] of [
  [0,'0%','normal'], [1,'<1%','normal'], [8000,'80%','near'],
  [9999,'99%','near'], [10000,'100%','full'], [10001,'>100%','over'], [12200,'122%','over'],
]) {
  const value = lights.budgetLevel(spent,10000,false);
  assert.equal(value.percent, percent);
  assert.equal(value.tone, tone);
  assert.equal(lights.lightLevel(value.ratio), Math.min(1,spent/10000));
  assert.deepEqual(lights.budgetLevel(spent,10000,true),{ratio:null,percent:'••••',tone:'neutral'});
}
assert.deepEqual(lights.budgetLevel(1,0,false),{ratio:1,percent:'—',tone:'over'});
assert.deepEqual(lights.budgetLevel(0,0,false),{ratio:0,percent:'—',tone:'full'});
for(const bad of [NaN,Infinity,-2,null]) assert.equal(lights.lightLevel(bad),0);
console.log('Budget and savings lights OK for thresholds, overrun, privacy and invalid input.');

// Derive coverage from the picker registry, including any themes added later.
function loadThemeModule(path) {
  const source = readFileSync(require.resolve(path), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const result = {};
  new Function('exports', outputText)(result);
  return result;
}
const { THEMES } = loadThemeModule('../src/theme/tokens.ts');
const { themeMotion, travel } = loadThemeModule('../src/theme/motion.ts');
const ids = THEMES.map(theme => theme.id).sort();
assert.ok(ids.length > 0 && new Set(ids).size === ids.length, 'Theme IDs must be unique');
assert.deepEqual(Object.keys(themeMotion).sort(), ids, 'Every selectable theme needs a motion profile');

const motions = new Map();
const paths = new Set();
assert.deepEqual(Object.keys(travel).sort(), ids, 'Every theme needs its own gesture');
for (const id of ids) {
  const profile = themeMotion[id];
  const frames = travel[id];
  assert.ok(frames.length >= 2 && frames[0][0] === 0 && frames.at(-1)[0] === 1, id + ' incomplete keyframes');
  frames.forEach((frame, i) => {
    assert.ok(frame.length === 5 && frame.every(Number.isFinite), id + ' invalid keyframe');
    assert.ok(!i || frame[0] > frames[i-1][0], id + ' unordered times');
    assert.ok(frame[4] > 0 && frame[4] <= 2, id + ' invalid scale');
  });
  const path = JSON.stringify(frames.map(frame => frame.slice(1)));
  assert.ok(!paths.has(path), id + ' repeats another theme trajectory');
  paths.add(path);
  for (const field of ['name', 'description', 'english']) {
    assert.ok(typeof profile[field] === 'string' && profile[field].trim(), id + ' needs ' + field);
  }
  for (const [field, min, max] of [
    ['duration', 100, 3000], ['stagger', 0, 300], ['press', .01, .12],
    ['radius', 2, 24], ['digits', 100, 500],
  ]) {
    const value = profile[field];
    assert.ok(Number.isFinite(value) && value >= min && value <= max, id + ' invalid ' + field + '=' + value);
  }
  assert.ok(['up', 'down', 'left', 'right', 'fade', 'pop'].includes(profile.shift), id + ' invalid shift');
  assert.equal(typeof profile.easing, 'function', id + ' needs an easing curve');
  const samples = Array.from({ length: 121 }, (_, i) => profile.easing(i / 120));
  assert.ok(Math.abs(samples[0]) < 1e-6 && Math.abs(samples.at(-1) - 1) < 1e-6, id + ' must settle exactly');
  assert.ok(samples.every(v => Number.isFinite(v) && v >= -.1 && v <= 1.12), id + ' excessive rebound');
  assert.ok(samples.some(v => v > 0 && v < 1), id + ' skips all intermediate values');

  // Compare the motion a user sees, ignoring names, colours and subpixel noise.
  const signature = JSON.stringify([profile.duration, profile.stagger, profile.digits,
    profile.shift, profile.press, samples.map(v => Math.round(v * 100))]);
  assert.ok(!motions.has(signature), id + ' repeats the motion of ' + motions.get(signature));
  motions.set(signature, id);
}
console.log('Motion profiles OK for all ' + ids.length + ' selectable themes.');

// Resolve the first accessibility query after a newer event, and exercise
// unmount/remount without a device or an actual user's preferences.
function checkMotionPreference() {
  const source = readFileSync(require.resolve('../src/hooks/useMotion.ts'), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: {target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS},
  }).outputText;
  const events = new Map();
  const cleanups = [];
  const hooks = {};
  const app = {motion:true, themeId:'graphite'};
  let resolveInitial;
  let sheet = null;
  const addEventListener = (name, fn) => {
    assert.ok(!events.has(name), 'duplicate listener for '+name);
    events.set(name, fn);
    return {remove:()=>events.delete(name)};
  };
  const modules = {
    react: {
      useState:()=>[sheet,apply=>{sheet=apply(sheet);}],
      useLayoutEffect:effect=>effect(),
      useSyncExternalStore(subscribe, get) {
      cleanups.push(subscribe(()=>{}));
      return get();
    }},
    'react-native': {
      AppState:{currentState:'active', addEventListener},
      AccessibilityInfo:{addEventListener, isReduceMotionEnabled:()=>({then:resolve=>{resolveInitial=resolve;}})},
    },
    '../store/AppContext':{useApp:()=>app},
    '../theme/motion':{themeMotion},
  };
  new Function('require','exports',js)(key=>modules[key],hooks);
  assert.equal(hooks.useSheetAnimation(false),'none');
  events.get('reduceMotionChanged')(true);
  resolveInitial(false);
  assert.equal(hooks.useMotion(),false);
  events.get('reduceMotionChanged')(false);
  assert.equal(hooks.useSheetAnimation(false),'fade');
  app.themeId='vinyl';
  assert.equal(hooks.useSheetAnimation(true),'slide');
  events.get('change')('background');
  assert.equal(hooks.useMotion(),false);
  assert.equal(hooks.useSheetAnimation(true),'slide');
  events.get('change')('active');
  app.motion=false;
  assert.equal(hooks.useSheetAnimation(true),'slide');
  hooks.useSheetAnimation(false);
  assert.equal(hooks.useSheetAnimation(true),'none');
  assert.equal(hooks.useMotion(true),true);
  events.get('change')('background');
  assert.equal(hooks.useMotion(true),false);
  events.get('change')('active');
  assert.equal(hooks.useMotion(),false);
  cleanups.splice(0).forEach(remove=>remove());
  assert.equal(events.size,0);
  app.motion=true;
  assert.equal(hooks.useMotion(),false);
  resolveInitial(false);
  assert.equal(hooks.useMotion(),true);
  cleanups.forEach(remove=>remove());
  assert.equal(events.size,0);
}
checkMotionPreference();


// A nested transparent Text can still leave a second image of the amount on Android.
// The actual render tree must contain exactly one price, also during a rapid edit.
function checkSingleAmount() {
  const src = readFileSync(require.resolve('../src/components/MotionAmount.tsx'), 'utf8');
  const js = ts.transpileModule(src, {fileName:'MotionAmount.tsx', compilerOptions: {
    target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.React,
  }}).outputText;
  const app = {themeId:'ocean', hideAmount:false};
  const from = {current:'68.50'};
  const React = {
    createElement:(type,props,...children)=>({type,props,children}),
    useRef:()=>from, useState:initial=>[initial(),()=>{}], useLayoutEffect:effect=>effect(),
  };
  let starts = 0;
  const modules = {
    react:{__esModule:true,default:React,...React},
    'react-native':{
      Animated:{View:'view',Value:class {setValue(){} interpolate(){}},
        timing:()=>({start(){starts++},stop(){}})},
      Text:'text', Platform:{OS:'android'}, StyleSheet:{flatten:s=>s},
    },
    '../hooks/useMotion':{useMotion:()=>true},
    '../store/AppContext':{useApp:()=>app},
    '../theme/motion':{themeMotion},
    '../utils/numberMotion':mod,
  };
  const component = {};
  new Function('require','exports',js)(key=>modules[key],component);
  const content = node => typeof node==='string' ? node : node?.children?.map(content).join('') ?? '';
  const render = value => content(component.MotionAmount({prefix:'¥ ', value, style:{fontSize:41}}));
  assert.equal(render('76.50'),'¥ 76.50');
  assert.equal(render('76.51'),'¥ 76.51');
  assert.equal(starts,2);
  app.hideAmount=true;
  assert.equal(render('****'),'¥ ****');
  app.hideAmount=false;
  assert.equal(render('76.51'),'¥ 76.51');
  assert.equal(starts,2);
}
checkSingleAmount();
