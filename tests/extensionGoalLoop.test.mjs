// v2.7.0 autonomous goal loop: user said "the issue i need keep telling ai
// what to do step by step i want him to keep going with work until it
// finish". One goal must plan/execute/observe/replan across many rounds
// with NO per-step prompting, stopping only at done / final approval /
// essential blocker / safety budget (resumable).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runGoalLoop, createGoal, goalSnapshot, resumableGoal, isEssentialBlocker, GOAL_LIMITS } from '../extensions/lbc-browser/goalLoop.js';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const step = (label, extra = {}) => ({ type: 'click', target: label, label, ...extra });
const okExec = async steps => ({ log: steps.map(s => ({ status: 'done', message: s.label })), summary: 'ok', result: { title: 'Page' } });
const page = async () => ({ title: 'Page', url: 'https://example.com', text: 'x', elements: [] });

test('long task: many rounds keep going until done, no user prompting', async () => {
  let round = 0; const progress = [];
  const plan = async (goal, pg, obs, r, mode) => {
    round++;
    if (mode === 'verify') return round >= 10
      ? { source: 'lbc-ai', done: true, steps: [], reply: 'All 5 pages checked and summarized.' }
      : { source: 'lbc-ai', done: false, steps: [step('Next page ' + round)], reply: 'Continuing…' };
    return { source: 'lbc-ai', done: false, steps: [step('Open page 1')], reply: 'Starting.' };
  };
  const r = await runGoalLoop('check all my pages and summarize', {
    plan, execute: okExec, observe: page, onProgress: t => progress.push(t) });
  assert.equal(r.status, 'done');
  assert.ok(r.state.stepsDone >= 5, 'executed many steps autonomously: ' + r.state.stepsDone);
  assert.ok(progress.length >= 5, 'progress updates in chat');
  assert.match(r.reply, /summarized/);
});

test('ordinary blocked step replans around it instead of handing back', async () => {
  let calls = 0;
  const plan = async (g, pg, obs, r, mode) => mode === 'verify'
    ? { source: 'lbc-ai', done: true, steps: [], reply: 'Done via other route.' }
    : { source: 'lbc-ai', steps: [step(calls ? 'Create post (toolbar)' : 'Create a post')] };
  const execute = async steps => ++calls === 1
    ? { log: [{ status: 'blocked', message: 'Not found: Create a post' }], summary: 'blocked' }
    : okExec(steps);
  const r = await runGoalLoop('post update on my page', { plan, execute, observe: page, onProgress: () => {} });
  assert.equal(r.status, 'done'); assert.equal(calls, 2);
});

test('essential blocker stops and saves resumable goal', async () => {
  const r = await runGoalLoop('check my account', {
    plan: async () => ({ source: 'lbc-ai', steps: [step('Open account')] }),
    execute: async () => ({ log: [{ status: 'blocked', message: 'CAPTCHA: verify you are human' }], summary: 'blocked' }),
    observe: page, onProgress: () => {} });
  assert.equal(r.status, 'blocked'); assert.match(r.question, /CAPTCHA/);
  assert.equal(resumableGoal(goalSnapshot(r.state)).goal, 'check my account');
  assert.ok(isEssentialBlocker('Please sign in')); assert.ok(!isEssentialBlocker('Not found: Create a post'));
});

test('final submit becomes ready-approval, never auto-clicked', async () => {
  let executed = [];
  const r = await runGoalLoop('post about lbc ultra', {
    initialSteps: [step('Draft', { compose: true, value: 'caption' }),
      step('Post', { finalSubmit: true })],
    plan: async () => { throw new Error('should not plan'); },
    execute: async steps => { executed.push(...steps.map(s => s.label)); return okExec(steps); },
    observe: page, onProgress: () => {} });
  assert.equal(r.status, 'ready-approval'); assert.equal(r.draft, 'caption');
  assert.deepEqual(executed, ['Draft']); // final Post NOT executed
});

test('budget pause is resumable with fresh chunk, same goal', async () => {
  const plan = async (g, pg, obs, r, mode) => mode === 'verify'
    ? { source: 'lbc-ai', done: false, steps: [step('More ' + Math.random())] }
    : { source: 'lbc-ai', steps: [step('Start')] };
  const r = await runGoalLoop('big job', { plan, execute: okExec, observe: page,
    onProgress: () => {}, limits: { maxRounds: 3 } });
  assert.equal(r.status, 'budget');
  const resumed = resumableGoal(goalSnapshot(r.state));
  assert.equal(resumed.goal, 'big job'); assert.ok(resumed.log.length > 0);
});

test('stop pauses; planner-down blocks resumably, never fakes done', async () => {
  let n = 0;
  const stopped = await runGoalLoop('job', {
    plan: async (g, pg, obs, r, mode) => ({ source: 'lbc-ai', done: false, steps: [step('S' + (++n))] }),
    execute: okExec, observe: page, onProgress: () => {}, shouldStop: () => n >= 2 });
  assert.equal(stopped.status, 'paused');
  const down = await runGoalLoop('job', {
    plan: async () => ({ source: 'local', steps: [], error: { kind: 'signed-out', message: 'sign in' } }),
    execute: okExec, observe: page, onProgress: () => {} });
  assert.equal(down.status, 'blocked'); assert.equal(down.error.kind, 'signed-out');
});

test('identical repeated plan stops instead of looping forever', async () => {
  const r = await runGoalLoop('job', {
    plan: async () => ({ source: 'lbc-ai', done: false, steps: [step('Same')] }),
    execute: okExec, observe: page, onProgress: () => {} });
  assert.equal(r.status, 'blocked'); assert.match(r.question, /repeated/);
  assert.ok(r.state.round <= GOAL_LIMITS.maxRounds);
});

test('panel + server wiring, version 2.7.0 everywhere', () => {
  const panel = read('extensions/lbc-browser/sidepanel.js');
  for (const needle of ['runGoalLoop', 'resumeGoal', 'Continue goal', 'stopRequested',
    'keep going until it’s done', 'GOAL_KEY', "mode: mode || (round > 1 ? 'continue' : 'plan')"])
    assert.ok(panel.includes(needle), needle);
  const server = read('base44/functions/lbcExtensionPlan/entry.ts');
  assert.ok(server.includes('CONTINUE MODE (autonomous goal loop)'));
  assert.equal(JSON.parse(read('extensions/lbc-browser/manifest.json')).version, '2.7.0');
  assert.ok(read('extensions/lbc-browser/background.js').includes("VERSION = '2.7.0'"));
  assert.ok(read('extensions/lbc-browser/README.md').includes('autonomous goal loop'));
});
