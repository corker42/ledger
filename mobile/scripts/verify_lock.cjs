// node scripts/verify_lock.cjs — exercise the production hook with controlled native event ordering.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const source = readFileSync(join(__dirname, '../src/pages/LockScreen.tsx'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React,
} });

function setup(os = 'android', enabled = true) {
  let now = 100, prompts = 0, answer, onChange, cursor, effects, dirty;
  const slots = [];
  function useState(initial) {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return [slots[i], next => {
      if (slots[i] !== next) { dirty = true; slots[i] = next; }
    }];
  }
  const react = {
    useState, useRef: current => useState({ current })[0],
    useSyncExternalStore: (_, snapshot) => snapshot(),
    useCallback(fn, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((d, j) => d !== slots[i].deps[j])) slots[i] = {fn, deps};
      return slots[i].fn;
    },
    useEffect(fn, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((d, j) => d !== slots[i][j])) effects.push(fn);
      slots[i] = deps;
    },
  };
  const AppState = { currentState: 'active', addEventListener(_, fn) { onChange = fn; return {remove(){}}; } };
  const modules = {
    '../i18n': { t: zh => zh },
    react, 'react-native': { AppState, Platform: { OS: os } },
    '../repo/settings': { lockEnabled: () => enabled },
    'expo-local-authentication': {
      authenticateAsync() { prompts++; return new Promise(resolve => { answer = resolve; }); },
    },
  };
  const api = {};
  new Function('require', 'exports', 'Date', outputText)(id => modules[id] || {}, api, {now: () => now});
  function render(ready = true) {
    let gate;
    do {
      dirty = false; cursor = 0; effects = [];
      gate = api.useLockGate(ready);
      for (const effect of effects) effect();
    } while (dirty);
    return gate;
  }
  return {
    render, prompts: () => prompts, resolve: success => answer({success}),
    change(state, ms = 0) { now += ms; AppState.currentState = state; onChange(state); return render(); },
  };
}

async function main() {
  const open = setup('android', false);
  assert.equal(open.render(false).admitted, false);
  assert.equal(open.render().admitted, true);
  const app = setup();
  const cold = app.render();
  assert.equal(cold.admitted, false);
  const auth = cold.unlock();
  await cold.unlock();
  assert.equal(app.prompts(), 1);
  app.change('background');
  app.resolve(true);
  await auth;
  assert.equal(app.render().admitted, false);
  assert.equal(app.render().canConsumeQuick(), false);
  const resumed = app.change('active', 180);
  assert.equal(resumed.admitted, true);
  assert.equal(resumed.locked, false);
  assert.equal(resumed.canConsumeQuick(), true);
  assert.equal(app.change('background').admitted, true); // keep editor mounted
  assert.equal(app.change('active', 100).locked, true); // PIN success cannot be reused
  assert.equal(app.render().canConsumeQuick(), false);
  const retry = app.render().unlock();
  app.resolve(true);
  await retry;
  assert.equal(app.render().locked, false);

  for (const [os, success, delay] of [
    ['android', false, 90], ['android', true, 2000], ['android', true, -50], ['ios', true, 90],
  ]) {
    const test = setup(os);
    const pending = test.render().unlock();
    test.change('background');
    test.resolve(success);
    await pending;
    const gate = test.change('active', delay);
    assert.equal(gate.admitted, false);
    assert.equal(gate.locked, true);
    assert.ok(gate.error);
    assert.equal(gate.canConsumeQuick(), false);
  }
  console.log('Lock gate OK: PIN before resume, expiry, cancellation, retry, iOS, widget guard, editor retention');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
