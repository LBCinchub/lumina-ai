import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
import { parseIntent, composeSteps, ACCESS_GRANT } from '../extensions/lbc-browser/taskParser.js';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// Exact failing phrases, v2.2.0 Facebook transcript (2026-12-24).
test('post for me: compose intent, asks content, no approval-first click', () => {
  const i = parseIntent('post for me on facebook in the my page');
  assert.equal(i.kind, 'compose'); assert.equal(i.needsContent, true);
  assert.equal(i.site.name, 'Facebook'); assert.deepEqual(i.steps, []);
  const j = parseIntent('post on facebook saying LBC Network is live');
  assert.equal(j.kind, 'compose'); assert.equal(j.content, 'LBC Network is live');
  assert.deepEqual(j.steps.map(s => s.type), ['click', 'type', 'click']);
  assert.equal(j.steps[0].composeOpen, true); assert.equal(j.steps[0].risky, false);
  assert.ok(j.steps[0].targets.includes('Create a post'));
  assert.equal(j.steps[1].compose, true); assert.equal(j.steps[1].risky, false);
  assert.equal(j.steps[1].value, 'LBC Network is live');
  assert.equal(j.steps[2].finalSubmit, true); assert.equal(j.steps[2].risky, true);
  assert.equal(j.steps[2].target, 'Post');
  const k = parseIntent('write a post saying hello fam');
  assert.equal(k.kind, 'compose'); assert.equal(k.content, 'hello fam');
  assert.ok(parseIntent('post this')[0] === undefined); // bare final post stays task
  assert.equal(parseIntent('post this').kind, 'task');
});
test('access grant phrases are acked, never post content / converse', () => {
  for (const q of ['i give u the access', 'here u go.', 'you have access'])
    assert.equal(parseIntent(q).kind, 'access', q);
  assert.ok(ACCESS_GRANT.test('i give u the access'));
});
test('planner bridge: status 0 is no-site-tab, never ready', async () => {
  const src = read('extensions/lbc-browser/planner.js');
  assert.match(src, /status === 0\) return 'no-site-tab'/);
  assert.match(src, /plannerError\('no-site-tab'\)/);
  assert.match(src, /session-expired/); assert.match(src, /hasToken/);
  const bg = read('extensions/lbc-browser/background.js');
  assert.match(bg, /no_site_tab/); assert.match(bg, /for \(const t of tabs\)/);
  assert.match(read('extensions/lbc-browser/content.js'), /hasToken: !!token/);
  assert.ok(!read('extensions/lbc-browser/content.js').includes('token:'), 'token itself never returned');
});
test('background: draft not risky, contenteditable, exact Post match', () => {
  const bg = read('extensions/lbc-browser/background.js');
  for (const k of ['composeOpen', 'finalSubmit', 'contenteditable', 'insertText',
                   'labelOf(e) === q', 'Cancelled — nothing was posted', 'step.approved'])
    assert.ok(bg.includes(k), k);
});
test('panel: plain chat, inline approval/mic/sign-in, stop hidden', () => {
  const h = read('extensions/lbc-browser/sidepanel.html');
  assert.ok(!h.match(/chip|pill|Your data|id="log"/));
  assert.match(h, /id="stop" hidden/);
  const sp = read('extensions/lbc-browser/sidepanel.js');
  for (const k of ['pendingCompose', 'awaitingContent', 'What should the post say',
                   'Post it', 'Cancel', 'Allow microphone', 'getUserMedia',
                   'Open lbchub.site to sign in', 'ACCESS_GRANT'])
    assert.ok(sp.includes(k), k);
  assert.equal(JSON.parse(read('extensions/lbc-browser/manifest.json')).version, '2.4.0');
});
