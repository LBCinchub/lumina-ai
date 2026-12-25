import test from 'node:test'; import assert from 'node:assert';
import { sanitizeSteps, planTask } from '../extensions/lbc-browser/planner.js';
import { parseIntent, parseTask, resolveSite } from '../extensions/lbc-browser/taskParser.js';
test('sanitize + risky', () => { const s = sanitizeSteps([{ type: 'open', url: 'https://hajwheels.com', label: 'open' }, { type: 'click', target: 'Buy now', label: 'click Buy' }, { type: 'evil' }]); assert.equal(s.length, 2); assert.equal(s[1].risky, true); });
test('parser intent table: real control, no silent search', () => {
  const cases = [
    ['HEY','chat',[]],['hello','chat',[]],['thanks','chat',[]],['help','chat',[]],
    ['OPEN GIT HUB','task',['open']],['open github','task',['open']],
    ['CONNECT MY GITHUB','task',['open','note']],
    ['OPEN GITHUB AND CONNECTED','task',['open','note']],
    ['sign in to my github','task',['open','click']],
    ['i wanna sign in to my github','task',['open','click']],
    ['log in to gmail','task',['open','click']],
    ['check my github','task',['open','read']],
    ['check my emails','task',['open','read']],
    ['open youtube','task',['open']],
    ['search winter tires Ottawa','task',['search']],
    ['google tire prices','task',['search']],
    ['open hajwheels.com, then click Book Appointment, then read the page','task',['open','click','read']],
    ['read this page','task',['read']],['summarize this page','task',['read']],
    ['scroll down','task',['scroll']],['type "hello" into search','task',['type']],
    ['what is the weather','converse',[]],['do the thing please','converse',[]],['open my bank','clarify',[]],
  ];
  for (const [text, kind, types] of cases) {
    const i = parseIntent(text);
    assert.equal(i.kind, kind, text);
    assert.deepEqual(i.steps.map(s => s.type), types, text);
    if (kind === 'chat' || kind === 'clarify') assert.ok(i.reply.length > 10, text + ' replies');
  }
  assert.equal(parseIntent('OPEN GIT HUB').steps[0].url, 'https://github.com');
  const signin = parseIntent('sign in to my github');
  assert.equal(signin.steps[1].target, 'Sign in'); assert.equal(signin.steps[1].risky, false); // sign-in click is preparation; approval at final login submit
  assert.match(parseIntent('CONNECT MY GITHUB').steps[1].label, /yours to finish/);
  assert.equal(resolveSite('GIT HUB').url, 'https://github.com');
  assert.deepEqual(parseTask('HEY'), []);
});
test('planner failures surface visibly, never silent search', async () => {
  const mk = impl => async () => impl;
  let p = await planTask('open github', null, mk({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) }));
  assert.equal(p.error.kind, 'signed-out'); assert.match(p.error.message, /signed in at lbchub\.site/);
  assert.deepEqual(p.steps.map(s => s.type), ['open']);
  p = await planTask('open github', null, mk({ ok: false, status: 404, json: async () => { throw 0; } }));
  assert.equal(p.error.kind, 'not-deployed');
  p = await planTask('open github', null, mk({ ok: false, status: 503, json: async () => ({ error: 'Planner not set up (LBC_API_KEY).' }) }));
  assert.equal(p.error.kind, 'server'); assert.match(p.error.message, /LBC_API_KEY/);
  p = await planTask('open github', null, async () => { throw new TypeError('Failed to fetch'); });
  assert.equal(p.error.kind, 'network');
  p = await planTask('open github', null, mk({ ok: true, status: 200, json: async () => ({ reply: 'ok', steps: [{ type: 'open', url: 'https://github.com', label: 'Open GitHub' }] }) }));
  assert.equal(p.source, 'lbc-ai'); assert.equal(p.error, undefined);
});
