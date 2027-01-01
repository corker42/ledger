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
