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
