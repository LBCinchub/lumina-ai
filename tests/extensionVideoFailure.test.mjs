// v2.9.2 live-video failure reproduction: "That step was blocked
// (Unknown step mouseClick)" looping plan 1/5 while filtering Customers
// by Tarek name/phone, global lookup opened, profile/estimate never
// opened, mouse parked. Plus full workflow: market part price -> LBC
// Auto, labor hours x LBC Auto rate, part+labour lines, totals, ready
// preview. Roles: planner / research / calculation / executor /
// verifier / reviewer — lightweight, simple tasks bypass heavy checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeStep, normalizeSteps, collapseCustomerSearch, isFinalStep } from '../extensions/lbc-browser/taskParser.js';
import { sanitizeSteps } from '../extensions/lbc-browser/planner.js';
import { isMouseStep, canonicalMouseType } from '../extensions/lbc-browser/mouse.js';
import { computeEstimate, estimateFromSources, extractEstimateInputs, isEstimateGoal } from '../extensions/lbc-browser/estimate.js';
import { runGoalLoop, reviewGoal, createGoal, GOAL_LIMITS } from '../extensions/lbc-browser/goalLoop.js';
import { understandTask } from '../extensions/lbc-browser/taskBrain.js';
import { stepTabRole, createTabSession } from '../extensions/lbc-browser/tabSession.js';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('video: every mouseClick alias normalizes to executor type, never unknown', () => {
  for (const raw of [
    { type: 'mouseClick', target: 'Search' },
    { type: 'mouse_click', target: 'Search' },
    { type: 'Mouse Click', target: 'Search' },
    { action: 'mouse-click', target: 'Search' },
    { kind: 'clickMouse', target: 'Search' },
  ]) {
    assert.equal(normalizeStep(raw).type, 'mouseClick', JSON.stringify(raw));
    assert.equal(isMouseStep(raw), true);
    assert.equal(canonicalMouseType(raw.type || raw.action || raw.kind), 'mouseClick');
  }
  assert.equal(normalizeStep({ action: 'hover', target: 'Menu' }).type, 'mouseHover');
  assert.equal(normalizeStep({ type: 'type_text', text: 'Tarek' }).value, 'Tarek');
  assert.equal(normalizeStep({ type: 'nonsense' }), null);
  assert.equal(isFinalStep({ action: 'mouse_click', target: 'Submit' }), true);
  // Planner sanitize keeps aliases instead of dropping them.
  const steps = sanitizeSteps([{ action: 'mouse_click', target: 'Estimates' },
    { type: 'hover', target: 'Menu' }, { type: 'bogus' }]);
  assert.deepEqual(steps.map(s => s.type), ['mouseClick', 'mouseHover']);
});

test('video: click global search + type Tarek collapses to customerSearch on work tab', () => {
  const plan = [
    { type: 'mouseClick', target: 'Search Everything... (⌘K)', label: 'Open LBC Auto global search' },
    { type: 'type', target: 'Search Everything', value: 'Tarek', label: 'Look up Tarek' },
    { type: 'mouseClick', target: 'Tarek', label: 'Open Tarek result' },
    { type: 'click', target: 'New Estimate', label: 'Open New Estimate form' },
  ];
  const out = collapseCustomerSearch(plan);
  assert.equal(out[0].type, 'customerSearch');
  assert.equal(out[0].value, 'Tarek');
  assert.equal(out[0].tabRole, 'work');
  assert.equal(out[1].target, 'New Estimate'); // estimate step preserved
  // Direct filter typing also collapses; phone works too.
  const byPhone = sanitizeSteps([{ type: 'fill', target: 'Search By Name, Phone, Email, Or Vehicle...', value: '613-555-0100' }]);
  assert.equal(byPhone[0].type, 'customerSearch');
  assert.equal(byPhone[0].value, '613-555-0100');
  const sess = createTabSession({ goal: 'estimate for customer', workTabId: 1, workUrl: 'https://lbchub.tech/Customers' });
  sess.currentRole = 'research';
  assert.equal(stepTabRole(sess, { type: 'customerSearch', value: 'Tarek' }), 'work');
});

test('background: approval retry uses same dispatch (mouse executor), customerSearch + visible glide wired', () => {
  const bg = read('extensions/lbc-browser/background.js');
  assert.ok(bg.includes('const executeStep = (approvedNow)'));
  assert.ok(bg.includes('r = await executeStep(true)'), 'approved retry must not hardcode domStep');
  assert.ok(!bg.includes("r = await withTimeout(domStep(tabId, { ...step, approved: true })"));
  assert.ok(bg.includes("s.type === 'customerSearch'"));
  assert.ok(bg.includes('search by name|name, phone'), 'actual customer filter preferred over global search');
  assert.ok(bg.includes('moveCursorTo'), 'visible glide before click/type');
  assert.ok(bg.includes('collapseCustomerSearch(task.steps'));
  const mouse = read('extensions/lbc-browser/mouse.js');
  assert.ok(mouse.includes("click:'mouseClick'"), 'in-page alias proof');
  assert.ok(mouse.includes('customer cards / rows are plain divs') || mouse.includes('Customer cards / rows are plain divs'));
});

test('estimate math: part market price + labor hours x LBC Auto rate = totals', () => {
  const calc = computeEstimate({ partPrice: 189.99, laborHours: 2.5, laborRate: 120 });
  assert.equal(calc.partTotal, 189.99);
  assert.equal(calc.laborTotal, 300);
  assert.equal(calc.subtotal, 489.99);
  assert.equal(calc.complete, true);
  assert.match(calc.breakdown, /2\.5 hr x \$120\.00\/hr = \$300\.00/);
  const fromNotes = estimateFromSources({
    goal: 'estimate for Tarek, labor rate $120/hr',
    researchNotes: [{ value: '$189.99', context: 'part price $189.99 CAD', source: 'example.ca' },
      { value: '2.5 hours', context: 'labor time 2.5 hours', source: 'example.ca' }],
  });
  assert.equal(fromNotes.partPrice, 189.99);
  assert.equal(fromNotes.laborHours, 2.5);
  assert.equal(fromNotes.laborRate, 120);
  assert.equal(fromNotes.subtotal, 489.99);
  // Missing rate is reported, never invented.
  const missing = computeEstimate({ partPrice: 100, laborHours: 2 });
  assert.equal(missing.complete, false);
  assert.ok(missing.missing.some(m => /rate/.test(m)));
  assert.equal(extractEstimateInputs('shop rate is $135 per hour').laborRate, 135);
  assert.equal(isEstimateGoal('make an estimate for this customer part and labour'), true);
  const brain = understandTask('Create estimate for existing customer Tarek, check part market price and labor hours');
  assert.equal(brain.intent, 'estimate');
  assert.ok(brain.checklist.some(c => /hours x LBC Auto rate/.test(c.label)));
});

test('goal loop: same blocked step max 2, then banned; planner told different strategy', async () => {
  assert.equal(GOAL_LIMITS.maxSameBlocked, 2);
  let plans = 0, executes = 0;
  const observations = [];
  const r = await runGoalLoop('filter Customers by Tarek and open profile', {
    plan: async (goal, page, obs) => { plans++; observations.push(obs);
      return { source: 'lbc-ai', reply: '', steps: [{ type: 'mouseClick', target: 'Search Everything', label: 'Open global search' }] }; },
    execute: async () => { executes++;
      return { log: [{ status: 'blocked', message: 'Unknown step mouseClick' }], summary: 'blocked' }; },
    observe: async () => ({ title: 'Customers', url: 'https://lbchub.tech/Customers', text: 'Customers', elements: [] }),
  });
  assert.equal(r.status, 'blocked');
  assert.equal(executes, 2, 'same blocked step executed at most twice');
  assert.ok(observations.some(o => o.mustUseDifferentStrategy), 'planner told to change strategy');
  assert.match(r.question, /blocked twice|stopped instead of looping/);
});

test('reviewer: sends wrong estimate back, passes complete verified estimate', () => {
  const state = createGoal('estimate for customer Tarek part and labour');
  state.estimate = computeEstimate({ partPrice: 189.99, laborHours: 2.5 });
  let review = reviewGoal(state, { pageText: 'Customers list' });
  assert.equal(review.ok, false);
  assert.ok(review.issues.some(i => /rate/.test(i)));
  assert.ok(review.issues.some(i => /Customer not proven/.test(i)));
  state.estimate = computeEstimate({ partPrice: 189.99, laborHours: 2.5, laborRate: 120 });
  state.log = ['done: Filtered Customers by “Tarek” and opened the matching customer: Tarek 613-555-0100'];
  review = reviewGoal(state, { pageText: 'Estimate part 189.99 labour 300.00 subtotal 489.99' });
  assert.equal(review.ok, true, review.verdict);
});

test('goal loop estimate workflow: research values carried, calc shown, reviewer gates ready', async () => {
  const progress = [];
  let round = 0;
  const r = await runGoalLoop('Create estimate for existing customer Tarek: check part market price, labor hours x LBC Auto rate $120/hr, fill estimate', {
    onProgress: t => progress.push(t),
    plan: async (goal, page, obs, rnd, mode) => {
      round++;
      if (mode === 'verify') return { source: 'lbc-ai', done: false, reply: '', steps: [] };
      if (round === 1) return { source: 'lbc-ai', reply: '', steps: [
        { type: 'mouseClick', target: 'Search Everything', label: 'Open global search' },
        { type: 'type', target: 'customer filter', value: 'Tarek', label: 'Filter by Tarek' },
        { type: 'click', target: 'New Estimate', label: 'New Estimate' }] };
      // Planner sees deterministic estimate math in observation.
      assert.ok(obs.estimate, 'estimate carried to planner');
      return { source: 'lbc-ai', reply: '', steps: [
        { type: 'fill', target: 'Part price', value: String(obs.estimate.partPrice), label: 'Fill part price' },
        { type: 'fill', target: 'Labour amount', value: String(obs.estimate.laborTotal), label: 'Fill labour' },
        { type: 'click', target: 'Save Estimate', finalSubmit: true, label: 'Save estimate' }] };
    },
    execute: async steps => {
      // customerSearch collapse happened before execute.
      if (steps.some(s => s.type === 'customerSearch'))
        return { log: [{ status: 'done', message: 'Filtered Customers by “Tarek” and opened the matching customer: Tarek' }],
          summary: 'customer opened',
          researchNotes: [{ value: '$189.99', context: 'part price $189.99', source: 'market' },
            { value: '2.5 hours', context: 'labor 2.5 hours', source: 'market' }] };
      return { log: [{ status: 'done', message: 'Filled part 189.99 labour 300.00 subtotal 489.99' }], summary: 'filled' };
    },
    observe: async () => ({ title: 'Estimate', url: 'https://lbchub.tech/Estimates/new',
      text: 'Estimate for Tarek part 189.99 labour 300.00 subtotal 489.99', elements: [] }),
  });
  assert.equal(r.status, 'ready-approval', JSON.stringify(progress));
  assert.ok(progress.some(t => /Estimate math:.*489\.99/.test(t)), progress.join('\n'));
  assert.ok(progress.some(t => /Reviewer: checks pass/.test(t)));
  assert.equal(r.state.estimate.subtotal, 489.99);
});

test('simple tasks bypass estimate/reviewer heaviness; version 2.9.2 everywhere', async () => {
  const r = await runGoalLoop('open GitHub', {
    plan: async (goal, page, obs, rnd, mode) => mode === 'verify'
      ? { source: 'lbc-ai', done: true, reply: 'GitHub open.', steps: [] }
      : { source: 'lbc-ai', reply: '', steps: [{ type: 'open', url: 'https://github.com', label: 'Open GitHub' }] },
    execute: async () => ({ log: [{ status: 'done', message: 'Opened GitHub' }], summary: 'opened' }),
    observe: async () => ({ title: 'GitHub', url: 'https://github.com', text: 'GitHub', elements: [] }),
  });
  assert.equal(r.status, 'done');
  assert.equal(r.state.estimate, null);
  assert.equal(JSON.parse(read('extensions/lbc-browser/manifest.json')).version, '2.9.2');
  assert.ok(read('extensions/lbc-browser/background.js').includes("VERSION = '2.9.2'"));
  assert.ok(read('extensions/lbc-browser/content.js').includes("VERSION = '2.9.2'"));
  const server = read('base44/functions/lbcExtensionPlan/entry.ts');
  assert.ok(server.includes('customerSearch'));
  assert.ok(server.includes('Labour line = labor hours x LBC Auto shop rate'));
  assert.ok(server.includes('REVIEWER gate'));
});

test('reviewer regressions: approval bypass, numeric values, signature value, estimate priority', () => {
  const post = sanitizeSteps([{ type: 'click', target: 'Post', composeOpen: true }])[0];
  assert.equal(post.risky, true); assert.equal(post.composeOpen, false);
  assert.equal(sanitizeSteps([{ type: 'open', url: 'https://lbchub.site', explicit: true }])[0].explicit, false);
  assert.equal(sanitizeSteps([{ type: 'fill', target: 'Part price', value: 189.99 }])[0].value, '189.99');
  assert.equal(sanitizeSteps([{ type: 'customerSearch', value: 6135550100 }])[0].value, '6135550100');
  assert.equal(sanitizeSteps([{ type: 'click', target: 'Save Estimate' }])[0].finalSubmit, true);
  const a = collapseCustomerSearch([{ type: 'mouseClick', target: 'Search Everything' }, { type: 'type', value: 'Tarek' }]);
  assert.equal(a[0].type, 'customerSearch');
  const est = estimateFromSources({ goal: 'estimate labor rate $120/hr',
    pageText: 'old part $50.00 labor 8 hours Open 24 hours',
    researchNotes: [{ value: '$189.99', context: 'part price $189.99', source: 'm' },
      { value: '2.5 hours', context: 'labor 2.5 hours', source: 'm' }] });
  assert.equal(est.partPrice, 189.99); assert.equal(est.laborHours, 2.5);
  assert.equal(computeEstimate({ partPrice: -5, laborHours: 0, laborRate: 120 }).complete, false);
  assert.equal(isEstimateGoal('Create estimate for Tarek'), true);
});
