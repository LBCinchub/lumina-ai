// v2.9.2 live-photo failure: "Service worker registration failed.
// Status code: 15 / Uncaught ReferenceError: min is not defined
// background.js:66" — a // comment had eaten the arrow of
//   const humanDelay = (min = 250, max = 650) // ... => sleep(...)
// node --check PASSES that (valid syntax, runtime crash at load), so
// this test actually LOADS the service worker with a chrome stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const dir = new URL('../extensions/lbc-browser/', import.meta.url);
const read = f => readFileSync(new URL(f, dir), 'utf8');
const jsFiles = readdirSync(dir).filter(f => f.endsWith('.js'));

test('every extension JS file passes node --check', () => {
  for (const f of jsFiles) execFileSync(process.execPath, ['--check', new URL(f, dir).pathname]);
});

test('no comment eats an arrow function body anywhere', () => {
  for (const f of jsFiles) {
    for (const [i, line] of read(f).split('\n').entries()) {
      assert.ok(!/\/\/.*=>/.test(line), `${f}:${i + 1} comment contains => : ${line.trim()}`);
    }
  }
});

test('service worker (background.js) loads without ReferenceError', async () => {
  const listeners = [];
  const ev = () => ({ addListener: fn => listeners.push(fn) });
  globalThis.chrome = {
    runtime: { id: 'test', onInstalled: ev(), onStartup: ev(), onMessage: ev() },
    sidePanel: { setOptions() {}, setPanelBehavior() {} },
    tabs: { onUpdated: ev(), onActivated: ev() },
    storage: { local: { get: async () => ({}), set: async () => {} } },
  };
  await import(new URL('background.js', dir).href + '?load-test=292');
  assert.ok(listeners.length >= 4, 'background registered its listeners');
  delete globalThis.chrome;
});

test('humanDelay is a real arrow function, version 2.9.2', () => {
  assert.ok(read('background.js').includes(
    'const humanDelay = (min = 250, max = 650) => sleep(min + Math.random() * (max - min));'));
  assert.equal(JSON.parse(read('manifest.json')).version, '2.9.2');
});
