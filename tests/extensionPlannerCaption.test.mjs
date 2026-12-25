import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
import { fallbackCaption, resolveDraftContent, isInstructionOrQuestion, LBC_ULTRA_UPDATE }
  from '../extensions/lbc-browser/profile.js';
import { verifyDraft, countOccurrences } from '../extensions/lbc-browser/composer.js';
import { diagDetail, plannerError } from '../extensions/lbc-browser/planner.js';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// Exact v2.5.0 failure: planner unavailable (no lbchub tab, background open
// failed) -> fallback asked "What should the post say?" -> user: "tell me
// the new update we did today" -> typed verbatim 5x in Facebook composer.
test('instruction is never draft text; caption generated from update context', () => {
  const r = resolveDraftContent('tell me the new update we did today',
    { topic: 'post for me about lbc ultra draft it and post it on lbc hub page' });
  assert.equal(r.generated, true);
  assert.notEqual(r.content, 'tell me the new update we did today');
  assert.ok(!r.content.toLowerCase().includes('tell me the new update'));
  assert.match(r.content, /LBC Ultra v2\.7\.0/);
  assert.match(r.content, /lbchub\.site\/browser/);
  assert.equal(isInstructionOrQuestion('tell me the new update we did today'), true);
  assert.equal(isInstructionOrQuestion('what we cab improve here'), true);
  // Explicit verbatim still works; plain dictated post stays verbatim.
  assert.equal(resolveDraftContent('say exactly: LBC fam, we are live!').content, 'LBC fam, we are live!');
  assert.equal(resolveDraftContent('LBC Network is live, fam!').generated, false);
  // Profile-driven caption when not about Ultra.
  const c = fallbackCaption({ profile: { name: 'LBC Network', products: 'tires', services: 'mechanic' },
    topic: 'post a new update about my products' });
  assert.match(c, /LBC Network/); assert.match(c, /tires/);
  assert.equal(LBC_ULTRA_UPDATE.version, '2.7.0');
});
test('verifyDraft exact-once: 5x repeat fails', () => {
  const v = 'tell me the new update we did today';
  assert.equal(verifyDraft(v.repeat(5), v), false);
  assert.equal(verifyDraft(v, v), true);
  assert.equal(countOccurrences(v.repeat(5), v), 5);
  const cap = 'LBC Ultra is here! Try it today.';
  assert.equal(verifyDraft(cap + cap, cap), false);
});
test('typing: clear first, one method, exact-once, no stacked input(data)', () => {
  const bg = read('extensions/lbc-browser/background.js');
  for (const k of ['clearComposer', 'verifiedOnce', 'ONE insertion method',
                   "execCommand('delete'", 'occurrences(a) === 1', 'typed once and verified'])
    assert.ok(bg.includes(k), k);
  // Synthetic beforeinput/input carrying data caused Lexical duplicates.
  assert.ok(!bg.includes("inputType: 'insertText', data: value"), 'no data-carrying synthetic input');
  assert.ok(!bg.includes("for (const ch of value.slice(0, 40))"), 'no keyup storm');
});
test('planner bridge: inject, ping, token wait, diagnostics, no token leak', () => {
  const bg = read('extensions/lbc-browser/background.js');
  for (const k of ['LBC_PING', "files: ['content.js']", 'redirectedOffSite',
                   'createdTab', 'bridge_unreachable', 'diag'])
    assert.ok(bg.includes(k), k);
  const ct = read('extensions/lbc-browser/content.js');
  for (const k of ['__lbcUltraBridge', 'readToken', 'base44_access_token',
                   'endpoint_html', 'bridge_fetch_failed', 'hasToken', "VERSION = '2.7.0'"])
    assert.ok(ct.includes(k), k);
  assert.ok(!ct.includes('token: token') && !ct.includes('data: { token'), 'token never returned');
  const pl = read('extensions/lbc-browser/planner.js');
  assert.ok(pl.includes('bridge-unreachable')); assert.ok(pl.includes('diagDetail'));
  assert.match(diagDetail({ error: 'bridge_unreachable: x', diag: { finalHost: 'lbchub.site', createdTab: true, tabsFound: 1, attempts: 3, hasToken: false } }),
    /lbchub\.site.*background tab.*no sign-in token/);
  assert.match(plannerError('bridge-unreachable', 'host lbchub.site').message, /bridge.*failed \(host lbchub\.site\)/);
});
test('panel fallback generates caption, version 2.7.0 everywhere', () => {
  const sp = read('extensions/lbc-browser/sidepanel.js');
  for (const k of ['fallbackCaption', 'resolveDraftContent', 'Built-in fallback caption',
                   'isInstructionOrQuestion(st.value)'])
    assert.ok(sp.includes(k), k);
  assert.equal(JSON.parse(read('extensions/lbc-browser/manifest.json')).version, '2.7.0');
  assert.ok(read('extensions/lbc-browser/background.js').includes("VERSION = '2.7.0'"));
});
