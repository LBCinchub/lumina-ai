import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
import { pickCandidate, scoreOpener, scoreTextbox, verifyDraft, stepSignature, MAX_COMPOSE_ATTEMPTS }
  from '../extensions/lbc-browser/composer.js';
import { composeSteps } from '../extensions/lbc-browser/taskParser.js';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// Exact v2.4.0 failure (2026-12-24, Facebook LBC HUB professional_dashboard):
// caption generated, then "Not found: Create a post / What's on your mind…",
// screenshot "'<all_urls>' or 'activeTab' permission is required", vision
// off, then a verify/retry loop claiming the preview never showed the draft.

// Fixture: professional_dashboard element map as readTab now emits it —
// icon-only toolbar opener (aria-label only), final Post, search box.
const dashboard = [
  { idx: 1, selector: '[data-lbc-idx="1"]', label: 'Search Facebook', ariaLabel: 'Search Facebook', role: 'textbox', tag: 'input', x: 120, y: 40, height: 36 },
  { idx: 2, selector: '[data-lbc-idx="2"]', label: '', ariaLabel: 'Create post', role: 'button', tag: 'div', x: 880, y: 90, height: 40, inToolbar: true, inDashboard: true },
  { idx: 3, selector: '[data-lbc-idx="3"]', label: 'Post', ariaLabel: '', role: 'button', tag: 'div', x: 900, y: 900, height: 40 },
  { idx: 4, selector: '[data-lbc-idx="4"]', label: 'Insights', ariaLabel: '', role: 'link', tag: 'a', x: 100, y: 300, height: 32 },
];
// Fixture: composer dialog already open (user clicked Create post themselves).
const dialogOpen = [
  { idx: 5, label: 'Create post', ariaLabel: '', role: 'heading', tag: 'div', x: 500, y: 120, height: 30, inDialog: true },
  { idx: 6, selector: '[data-lbc-idx="6"]', label: '', ariaLabel: "What's on your mind, LBC HUB?", placeholder: '', role: 'textbox', tag: 'div', contentEditable: true, x: 500, y: 300, height: 120, inDialog: true },
  { idx: 7, label: 'Post', ariaLabel: '', role: 'button', tag: 'div', x: 700, y: 700, height: 40, inDialog: true, disabled: true },
  { idx: 8, label: 'Write a comment…', ariaLabel: 'Write a comment', role: 'textbox', tag: 'div', contentEditable: true, x: 500, y: 850, height: 36 },
];
test('dashboard: aria-label opener found, final Post never an opener', () => {
  const opener = pickCandidate(dashboard, 'opener');
  assert.equal(opener.idx, 2); assert.equal(opener.selector, '[data-lbc-idx="2"]');
  assert.equal(scoreOpener(dashboard[2]), 0); // "Post" is final, not opener
  assert.equal(pickCandidate(dashboard, 'textbox'), null); // search box is not composer
});
test('dialog open: textbox picked over comment box, disabled Post ignored', () => {
  const box = pickCandidate(dialogOpen, 'textbox');
  assert.equal(box.idx, 6);
  assert.ok(scoreTextbox(dialogOpen[1]) > scoreTextbox(dialogOpen[3]));
  assert.equal(scoreOpener(dialogOpen[2]), 0);
});
test('opener variants: whats on your mind / write something / bare Create in dashboard', () => {
  assert.ok(scoreOpener({ label: "What's on your mind, LBC HUB?", role: 'button', tag: 'div' }) >= 90);
  assert.ok(scoreOpener({ label: '', ariaLabel: 'Write something…', role: 'button', tag: 'div' }) > 0);
  assert.ok(scoreOpener({ label: 'Create', role: 'button', tag: 'div', inDashboard: true }) > 0);
  assert.equal(scoreOpener({ label: 'Create', role: 'button', tag: 'div' }), 0); // ambiguous elsewhere
  assert.equal(scoreOpener({ label: 'Create a post', role: 'button', tag: 'div', disabled: true }), 0);
});
test('verifyDraft: normalized chunk/head-tail, empty preview fails', () => {
  const caption = 'LBC Ultra v2.4.0 is here! Tell LBC Ultra what you want to do in Chrome.';
  assert.equal(verifyDraft(caption, caption), true);
  assert.equal(verifyDraft('LBC Ultra v2.4.0 is here! Tell LBC Ultra what you want…', caption), true);
  assert.equal(verifyDraft('', caption), false);
  assert.equal(verifyDraft('Create post', caption), false);
});
test('composeSteps: one composeDraft + final Post, media carried', () => {
  const steps = composeSteps('hello fam', 'Facebook', 'https://example.com/a.jpg');
  assert.deepEqual(steps.map(s => s.type), ['composeDraft', 'click']);
  assert.equal(steps[0].mediaUrl, 'https://example.com/a.jpg');
  assert.equal(steps[0].risky, false); assert.equal(steps[1].finalSubmit, true);
  assert.equal(MAX_COMPOSE_ATTEMPTS, 2);
  assert.notEqual(stepSignature(steps), stepSignature(composeSteps('other', 'Facebook')));
});
test('vision permission: <all_urls> optional, requested on eye gesture, never auto-off', () => {
  const m = JSON.parse(read('extensions/lbc-browser/manifest.json'));
  assert.equal(m.version, '2.5.0');
  assert.ok(m.optional_host_permissions.includes('<all_urls>'));
  assert.ok(m.permissions.includes('activeTab'));
  const sp = read('extensions/lbc-browser/sidepanel.js');
  for (const k of ['ensureVisionPermission', "origins: ['<all_urls>']", 'Allow screenshots',
                   'Vision stays on', 'noteVisionFailure', 'pendingReady', 'yes post it', 'try now'])
    assert.ok(sp.includes(k), k);
  // Capture failure must not disable vision: setVision(false) only on toggle/stop.
  assert.equal((sp.match(/setVision\(false\)/g) || []).length, 2);
  const bg = read('extensions/lbc-browser/background.js');
  for (const k of ["code = 'vision-permission'", 'captureVisibleTab', 'composeDraft',
                   'pickCandidate', 'verifyDraft', 'MAX_COMPOSE_ATTEMPTS', 'data-lbc-idx',
                   'ClipboardEvent', 'verified in the composer', "VERSION = '2.5.0'"])
    assert.ok(bg.includes(k), k);
});
test('no retry loop: blocked stops, identical verify steps stop', () => {
  const sp = read('extensions/lbc-browser/sidepanel.js');
  assert.ok(sp.includes('honest stop, no retry loop'));
  assert.ok(sp.includes('seenSignatures.has(stepSignature(verify.steps))'));
  assert.ok(sp.includes('stopping instead of looping'));
});
