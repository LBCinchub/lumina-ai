import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
import {
  createExtensionClient, dispatchBrowserInput, extensionStatusLabel, extensionVersion,
  summarizeExtensionResult, sanitizePlanSteps, knownSiteUrl,
} from '../src/lib/chromeExtension.js';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// Minimal window/document fakes: the fake extension answers postMessage
// requests exactly like extensions/lbc-browser/content.js does.
function fakeBrowser({ version = '2.0.0', answer = true } = {}) {
  const listeners = new Set();
  const sent = [];
  const win = {
    location: { origin: 'https://lbchub.site' },
    addEventListener: (t, h) => listeners.add(h),
    removeEventListener: (t, h) => listeners.delete(h),
    postMessage: (msg) => {
      sent.push(msg);
      if (!answer || msg.type !== 'LBC_EXT_REQUEST') return;
      const result = msg.action === 'ping'
        ? { ok: true, version, running: false, log: [] }
        : { ok: true, action: msg.action, payload: msg.payload, log: [{ status: 'done', message: 'ok' }] };
      queueMicrotask(() => [...listeners].forEach(h => h({
        data: { source: 'lbc-browser-extension', type: 'LBC_EXT_RESPONSE', id: msg.id, result },
      })));
    },
  };
  const doc = { documentElement: { dataset: version ? { lbcBrowserExtension: version } : {} } };
  return { win, doc, sent, listeners };
}

test('detection: dataset flag + ping verifies connected with version', async () => {
  const { win, doc, sent } = fakeBrowser();
  const client = createExtensionClient({ win, doc });
  assert.equal(extensionVersion(doc), '2.0.0');
  const state = await client.probe({ detectTimeoutMs: 50, pingTimeoutMs: 200 });
  assert.deepEqual({ status: state.status, version: state.version }, { status: 'connected', version: '2.0.0' });
  assert.equal(sent[0].source, 'lbc-ai-app');
  assert.equal(sent[0].action, 'ping');
  assert.equal(extensionStatusLabel(state), 'Extension connected ✓ v2.0.0 — agent can use your Chrome');
});

test('detection: absent extension and unanswered ping are not "connected"', async () => {
  const absent = fakeBrowser({ version: null });
  const s1 = await createExtensionClient(absent).probe({ detectTimeoutMs: 20, pingTimeoutMs: 50 });
  assert.equal(s1.status, 'absent');
  assert.match(extensionStatusLabel(s1), /Extension not detected — install\/open LBC Ultra/);

  const silent = fakeBrowser({ answer: false });
  const s2 = await createExtensionClient(silent).probe({ detectTimeoutMs: 20, pingTimeoutMs: 30 });
  assert.equal(s2.status, 'absent');
  assert.match(s2.error, /timed out/);
  assert.ok(extensionStatusLabel({ status: 'checking' }).length > 0, 'pill never empty');
});

test('request/response correlation, payload, timeout, cleanup', async () => {
  const { win, doc, sent, listeners } = fakeBrowser();
  const client = createExtensionClient({ win, doc });
  const r = await client.request('runTask', { text: 'search LBC Network' }, 200);
  assert.equal(r.ok, true);
  assert.equal(sent[0].type, 'LBC_EXT_REQUEST');
  assert.deepEqual(sent[0].payload, { text: 'search LBC Network' });
  assert.ok(sent[0].id);
  assert.equal(listeners.size, 0, 'listener cleaned up');

  const silent = fakeBrowser({ answer: false });
  const t = await createExtensionClient(silent).request('ping', {}, 30);
  assert.deepEqual(t, { ok: false, error: 'Extension timed out.' });
  assert.equal(silent.listeners.size, 0);
});

test('dispatch: connected extension gets task/search/open; absent gets preview', () => {
  const url = 'https://www.google.com/search?q=LBC%20Network';
  assert.deepEqual(
    dispatchBrowserInput('Search for LBC Network', { connected: true, url }),
    { kind: 'extension', action: 'search', payload: { query: 'LBC Network' } });
  assert.deepEqual(
    dispatchBrowserInput('LBC Network', { connected: true, url }),
    { kind: 'extension', action: 'runTask', payload: { text: 'LBC Network' } },
    'plain phrases go to the planner/task, never a silent search fallback');
  assert.deepEqual(
    dispatchBrowserInput('open hajwheels.com, then read the page', { connected: true, url: 'https://hajwheels.com' }),
    { kind: 'extension', action: 'runTask', payload: { text: 'open hajwheels.com, then read the page' } });
  assert.deepEqual(
    dispatchBrowserInput('hajwheels.com', { connected: true, url: 'https://hajwheels.com' }),
    { kind: 'extension', action: 'openTab', payload: { url: 'https://hajwheels.com' } });
  assert.deepEqual(
    dispatchBrowserInput('click submit', { connected: true, url }),
    { kind: 'extension', action: 'runTask', payload: { text: 'click submit' } },
    'risky tasks still go to the extension approval gate, never the preview');
  assert.deepEqual(
    dispatchBrowserInput('LBC Network', { connected: false, url }),
    { kind: 'preview', url });
  assert.deepEqual(dispatchBrowserInput('  ', { connected: true, url }), { kind: 'none' });
});

test('site wiring: home pill, /browser dispatch + stop/log, panel status', () => {
  const home = read('src/components/chat/ChatEmptyState.jsx');
  assert.ok(home.includes('ExtensionStatus'), 'home shows extension status pill');
  const page = read('src/pages/WebBrowser.jsx');
  for (const k of ['dispatchBrowserInput', 'ExtensionStatus', "extDo('stopTask'", "extDo('readPage'", 'Preview fallback', 'taskLog'])
    assert.ok(page.includes(k), k);
  assert.ok(!page.includes('browser engine is connected'), 'stale backend-ready footer removed');
  const panel = read('src/components/chat/BrowserPanel.jsx');
  assert.ok(panel.includes('useExtensionStatus') && panel.includes('extensionStatusLabel'));
});

test('dispatch: Julia phrases control Chrome, never degrade to search', () => {
  const url = 'https://www.google.com/search?q=HEY';
  assert.deepEqual(dispatchBrowserInput('HEY', { connected: true, url }), { kind: 'chat', text: 'HEY' });
  assert.deepEqual(dispatchBrowserInput('hey', { connected: false, url }), { kind: 'chat', text: 'hey' });
  assert.deepEqual(
    dispatchBrowserInput('OPEN GIT HUB', { connected: true, url }),
    { kind: 'extension', action: 'openTab', payload: { url: 'https://github.com' } });
  assert.deepEqual(
    dispatchBrowserInput('open github', { connected: false, url }),
    { kind: 'preview', url: 'https://github.com' });
  for (const phrase of ['CONNECT MY GITHUB', 'sign in to my github', 'check my github', 'Scroll down', 'read the page', 'click the first result', 'wait']) {
    const r = dispatchBrowserInput(phrase, { connected: true, url });
    assert.equal(r.kind, 'extension', phrase);
    assert.equal(r.action, 'runTask', phrase + ' must be a task, not search');
  }
  assert.equal(dispatchBrowserInput('check my github', { connected: false, url }).kind, 'needs-extension');
  assert.equal(knownSiteUrl('my git hub'), 'https://github.com');
  assert.equal(knownSiteUrl('some random words'), null);
});

test('summary: scroll/read/click report their outcome, no fabricated search URL', () => {
  const scroll = summarizeExtensionResult(
    { ok: true, log: [{ status: 'step', message: 'Scroll down' }, { status: 'done', message: 'Scrolled down' }] },
    { action: 'runTask' });
  assert.equal(scroll.tone, 'ok');
  assert.match(scroll.text, /Scrolled down/);
  assert.ok(!scroll.text.includes('google.com'), 'no fabricated search URL');
  assert.deepEqual(scroll.opened, []);

  const read = summarizeExtensionResult(
    { ok: true, page: { title: 'GitHub', url: 'https://github.com/', text: 'hello' } }, { action: 'readPage' });
  assert.match(read.text, /Read “GitHub”/);
  assert.deepEqual(read.opened, ['https://github.com/']);
  assert.equal(read.page.text, 'hello');

  const click = summarizeExtensionResult(
    { ok: true, log: [{ status: 'done', message: 'Clicked Sign in' }] }, { action: 'runTask' });
  assert.match(click.text, /Clicked Sign in/);
  assert.deepEqual(click.opened, []);

  const opened = summarizeExtensionResult({ ok: true, url: 'https://github.com', tabId: 1 }, { action: 'openTab' });
  assert.match(opened.text, /Opened in your Chrome: https:\/\/github\.com/);
  const searched = summarizeExtensionResult({ ok: true, url: 'https://www.google.com/search?q=LBC', tabId: 2 }, { action: 'search' });
  assert.match(searched.text, /Searched in your Chrome/);
});

test('summary: blocked/stopped/errors are plain language with next steps', () => {
  const blocked = summarizeExtensionResult(
    { ok: true, log: [{ status: 'done', message: 'Opened https://github.com' }, { status: 'blocked', message: 'You did not approve: click sign in' }] },
    { action: 'runTask' });
  assert.equal(blocked.tone, 'warn');
  assert.match(blocked.text, /needs your approval/);
  assert.deepEqual(blocked.opened, ['https://github.com'], 'actually-opened URL still reported');

  const stopped = summarizeExtensionResult(
    { ok: true, log: [{ status: 'stopped', message: 'Stopped by you.' }] }, { action: 'runTask' });
  assert.equal(stopped.tone, 'warn');
  assert.match(stopped.text, /Stopped/);

  const stop = summarizeExtensionResult({ ok: true, log: [{ status: 'stopped', message: 'Stop pressed.' }] }, { action: 'stopTask' });
  assert.match(stop.text, /Stop sent/);

  for (const [err, want] of [
    ['Extension not detected. Install/open LBC Ultra, then refresh.', /not detected/],
    ['Extension timed out.', /did not answer/],
    ['Not approved.', /approval/],
    ['Cannot access contents of url (tip: click LBC icon → Grant page access)', /Grant page access/],
  ]) {
    const s = summarizeExtensionResult({ ok: false, error: err }, { action: 'runTask' });
    assert.equal(s.tone, 'error');
    assert.match(s.text, want, err);
  }
});

test('planner steps are allowlist-sanitized before dispatch', () => {
  const steps = sanitizePlanSteps([
    { type: 'open', url: 'https://github.com', label: 'Open GitHub' },
    { type: 'open', url: 'javascript:alert(1)', label: 'evil' },
    { type: 'eval', label: 'nope' },
    { type: 'click', target: 'Sign in', label: 'Click sign in' },
    { type: 'read', label: 'Read the page' },
  ]);
  assert.deepEqual(steps.map(s => s.type), ['open', 'click', 'read']);
  assert.equal(steps[1].risky, true, 'sign-in click stays approval-gated');
  assert.deepEqual(sanitizePlanSteps('nope'), []);
});

test('wiring: /browser plans via signed-in page, summary-driven status, planner fn CORS', () => {
  const page = read('src/pages/WebBrowser.jsx');
  for (const k of ['summarizeExtensionResult', "functions.invoke('lbcExtensionPlan'", 'sanitizePlanSteps',
    'Add to Chrome — coming soon', 'aria-live="polite"', 'QUICK_ACTIONS', 'Copy text', 'Nothing run yet'])
    assert.ok(page.includes(k), k);
  assert.ok(!page.includes('` · ${url}`'), 'status line never appends an input-derived URL');
  assert.ok(!page.includes('setUrl(next)'), 'extension route never sets preview/search URL');
  const panel = read('src/components/chat/BrowserPanel.jsx');
  assert.ok(panel.includes('summarizeExtensionResult') && panel.includes('dispatchBrowserInput'));
  const fn = read('base44/functions/lbcExtensionPlan/entry.ts');
  for (const k of ['OPTIONS', 'chrome-extension', 'signed_out', 'planner_not_configured',
    'Access-Control-Allow-Origin', 'never degrade a command into a web search'])
    assert.ok(fn.includes(k), k);
  assert.ok(!fn.includes("error: 'Unauthorized'"), 'bare Unauthorized replaced with signed_out guidance');
});
