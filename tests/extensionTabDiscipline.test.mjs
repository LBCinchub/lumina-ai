// v2.9.2: tab discipline + persistent mouse + faster observation.
// Live failure: LBC Auto invoice task — agent checked market prices,
// then kept switching back to LBC Ultra, opening/closing, mouse gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTabSession, classifyOpen, stepTabRole, recordSwitch, recordProductive,
  detectSwitchLoop, extractResearchValues, mergeResearchNotes, formatResearchNotes,
  needsScreenshot, isFreshPageCache, clampCursor, sessionSummary } from '../extensions/lbc-browser/tabSession.js';
import { runGoalLoop, goalSnapshot, resumableGoal } from '../extensions/lbc-browser/goalLoop.js';
import { sanitizeSteps } from '../extensions/lbc-browser/planner.js';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const GOAL = 'create me invoice with existing customer check the market how much the part labor and come back put them in the estimate';
function invoiceSession() {
  return createTabSession({ goal: GOAL, workTabId: 11,
    workUrl: 'https://lbc-auto.example/invoices/new', workTitle: 'LBC Auto — New invoice' });
}

test('invoice scenario: work tab pinned, market goes to research tab', () => {
  const s = invoiceSession();
  assert.equal(s.established, true); // invoice goal on a real app page
  // Check market part price: separate research tab, work untouched.
  let d = classifyOpen(s, { type: 'open', url: 'https://parts.example/brake-rotor', tabRole: 'research' });
  assert.equal(d.action, 'open-research');
  s.research = { tabId: 22, url: 'https://parts.example/brake-rotor', title: 'Brake rotor' };
  // Even without tabRole, a different site never navigates work away.
  d = classifyOpen(s, { type: 'search', url: 'https://google.com/search?q=labor+rate' });
  assert.equal(d.action, 'navigate-research'); // reuses the one research tab
  // Planner tries to go back to LBC Ultra: refused, stay on work.
  d = classifyOpen(s, { type: 'open', url: 'https://lbchub.site/' });
  assert.equal(d.action, 'bridge-noop');
  // Return to LBC Auto: activate exact tab, NO reload (form kept).
  d = classifyOpen(s, { type: 'open', url: 'https://lbc-auto.example/invoices/new', tabRole: 'work' });
  assert.equal(d.action, 'activate-work');
  d = classifyOpen(s, { type: 'open', url: 'https://lbc-auto.example/dashboard' });
  assert.equal(d.action, 'activate-work'); // same site: still no navigate-away
});

test('plain open before work is established still adopts the site', () => {
  const s = createTabSession({ goal: 'open github', workTabId: 1, workUrl: 'https://google.com/', workTitle: 'Google' });
  assert.equal(s.established, false);
  assert.equal(classifyOpen(s, { type: 'open', url: 'https://github.com' }).action, 'navigate-work');
  // Explicit user ask for LBC Ultra itself is allowed.
  assert.equal(classifyOpen(s, { type: 'open', url: 'https://lbchub.site', explicit: true }).action, 'navigate-work');
});

test('estimate fields always type on work tab; research clicks stay research', () => {
  const s = invoiceSession();
  s.currentRole = 'research';
  assert.equal(stepTabRole(s, { type: 'click', target: 'Brake rotor' }), 'research');
  assert.equal(stepTabRole(s, { type: 'read' }), 'research');
  assert.equal(stepTabRole(s, { type: 'type', target: 'Labor hours', value: '2.5' }), 'work');
  assert.equal(stepTabRole(s, { type: 'fill', target: 'Estimate total', value: '420' }), 'work');
  assert.equal(stepTabRole(s, { type: 'type', target: 'Search parts', tabRole: 'research' }), 'research');
});

test('anti-loop: A-B-A-B switching detected, productive work resets', () => {
  const s = invoiceSession();
  let loop = false;
  for (const [role, id] of [['research', 22], ['work', 11], ['research', 22], ['work', 11], ['research', 22], ['work', 11]])
    loop = recordSwitch(s, role, id, '', Date.now());
  assert.equal(loop, true);
  // Normal workflow: out, read prices (productive), back — no loop.
  const s2 = invoiceSession();
  assert.equal(recordSwitch(s2, 'research', 22), false);
  recordProductive(s2);
  assert.equal(recordSwitch(s2, 'work', 11), false);
  assert.equal(detectSwitchLoop(s2.switches, s2.switchStreak), false);
  // Same-tab re-activate is not a switch.
  assert.equal(recordSwitch(s2, 'work', 11), false);
});

test('research values extracted, deduped, carried back', () => {
  const text = 'Brake rotor $189.99 CAD. Labor rate $120/hr, typical job 2.5 hours. Rotor again $189.99.';
  const vals = extractResearchValues(text, 'https://parts.example/rotor');
  assert.ok(vals.some(v => v.value.includes('189.99')));
  assert.ok(vals.some(v => /120/.test(v.value)));
  assert.ok(vals.some(v => /2\.5 hours/.test(v.value)));
  let notes = mergeResearchNotes([], text, 'https://parts.example/rotor');
  notes = mergeResearchNotes(notes, text, 'https://parts.example/rotor'); // no dupes
  assert.equal(notes.filter(n => n.value.includes('189.99')).length, 1);
  assert.match(formatResearchNotes(notes), /189\.99/);
  assert.match(sessionSummary({ ...invoiceSession(), researchNotes: notes }).researchNotes, /120/);
});

test('faster observation: DOM first, screenshot only when it earns it', () => {
  const rich = { url: 'https://lbc-auto.example/invoices/new', text: 'x'.repeat(900),
    elements: Array.from({ length: 30 }, (_, i) => ({ label: 'f' + i })), hasPassword: false };
  assert.equal(needsScreenshot({ visionOn: true, page: rich }).shot, false);
  assert.equal(needsScreenshot({ visionOn: true, page: rich, blocked: true }).shot, true);
  assert.equal(needsScreenshot({ visionOn: true, page: { ...rich, elements: [], text: '' } }).shot, true);
  assert.equal(needsScreenshot({ visionOn: true, page: rich, firstObserve: true }).shot, true);
  assert.equal(needsScreenshot({ visionOn: false, page: rich, blocked: true }).shot, false);
  assert.equal(needsScreenshot({ visionOn: true, page: { ...rich, hasPassword: true }, blocked: true }).shot, false);
  assert.equal(needsScreenshot({ visionOn: true, page: rich, firstObserve: true,
    lastShotAt: Date.now(), lastShotUrl: rich.url }).shot, false); // recent shot reused
  const cache = { tabId: 11, url: rich.url, at: Date.now(), page: rich };
  assert.equal(isFreshPageCache(cache, 11, rich.url), true);
  assert.equal(isFreshPageCache(cache, 22, rich.url), false);
  assert.deepEqual(clampCursor({ x: 1400, y: -5 }), { x: 1000, y: 0 });
});

test('goal loop carries researchNotes + tabSession to planner, persists', async () => {
  const seen = [];
  let round = 0;
  const result = await runGoalLoop(GOAL, {
    observe: async () => ({ title: 'LBC Auto', url: 'https://lbc-auto.example/invoices/new', text: 'Estimate customer vehicle New Estimate part 189.99 labour 300.00', elements: [] }),
    plan: async (goal, page, observation) => {
      seen.push(observation);
      round++;
      if (round === 1) return { source: 'lbc-ai', reply: '', steps: [
        { type: 'open', url: 'https://parts.example/rotor', tabRole: 'research', label: 'Check part price' },
        { type: 'read', label: 'Read price' }] };
      if (round === 2) return { source: 'lbc-ai', reply: '', steps: [
        { type: 'type', target: 'Part price', value: '189.99', tabRole: 'work', label: 'Fill estimate part price' }] };
      return { source: 'lbc-ai', reply: 'Estimate filled with researched prices.', done: true, steps: [] };
    },
    execute: async steps => ({ log: [{ status: 'done', message: 'Filtered Customers by “Tarek” and opened the matching customer: Tarek' },
        ...steps.map(s => ({ status: 'done', message: s.label }))],
      summary: 'done', researchNotes: [{ value: '$189.99', context: 'part price Brake rotor $189.99', source: 'parts.example' },
        { value: '2.5 hours', context: 'labor 2.5 hours at $120/hr', source: 'parts.example' }],
      tabSession: { workUrl: 'https://lbc-auto.example/invoices/new', currentRole: 'work', researchNotes: '$189.99' } }),
    onProgress: () => {},
  });
  assert.equal(result.status, 'done');
  // Verify/continue rounds saw the carried-back price.
  assert.ok(seen.some(o => JSON.stringify(o?.researchNotes || []).includes('189.99')));
  const snap = goalSnapshot(result.state);
  assert.ok(JSON.stringify(snap.researchNotes).includes('189.99'));
  assert.ok(resumableGoal({ ...snap, status: 'paused' }));
  // tabRole survives planner sanitization.
  assert.equal(sanitizeSteps([{ type: 'open', url: 'https://parts.example', tabRole: 'research' }])[0].tabRole, 'research');
  assert.equal(sanitizeSteps([{ type: 'open', url: 'https://x.example', tabRole: 'bridge' }])[0].tabRole, undefined);
});

test('wiring: bridge never fronts, cursor re-injected, version 2.9.2', () => {
  const bg = read('extensions/lbc-browser/background.js');
  for (const needle of ['classifyOpen', 'bridge-noop', 'activate-work', 'ensureCursorInPage',
    'chrome.tabs.onUpdated.addListener', 'chrome.tabs.onActivated.addListener',
    'getTabSession', 'researchNotes', "active: false", "VERSION = '2.9.2'"])
    assert.ok(bg.includes(needle), 'background missing ' + needle);
  assert.ok(!bg.includes("tabs.update(tabs[0].id, { active: true })") || bg.includes('openSiteSignIn'));
  const mouse = read('extensions/lbc-browser/mouse.js');
  assert.ok(mouse.includes('ensureCursorInPage') && mouse.includes('fromX'));
  const panel = read('extensions/lbc-browser/sidepanel.js');
  for (const needle of ['observeTab', 'needsScreenshot', 'isFreshPageCache', 'getTabSession'])
    assert.ok(panel.includes(needle), 'panel missing ' + needle);
  const entry = read('base44/functions/lbcExtensionPlan/entry.ts');
  assert.ok(entry.includes('TAB DISCIPLINE') && entry.includes('tabRole=research'));
  assert.equal(JSON.parse(read('extensions/lbc-browser/manifest.json')).version, '2.9.2');
  assert.ok(read('extensions/lbc-browser/content.js').includes("VERSION = '2.9.2'"));
  assert.ok(read('extensions/lbc-browser/README.md').includes('2.9.2'));
});
