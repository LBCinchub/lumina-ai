// v2.8.0: organized task brain + visible mouse control inside the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { understandTask, sanitizeUnderstanding, mergeChecklist, formatUnderstanding } from '../extensions/lbc-browser/taskBrain.js';
import { mousePath, mouseDurationMs, isMouseStep, runMouseInPage, MOUSE_TYPES } from '../extensions/lbc-browser/mouse.js';
import { sanitizeSteps } from '../extensions/lbc-browser/planner.js';
import { createGoal, goalSnapshot, runGoalLoop } from '../extensions/lbc-browser/goalLoop.js';
import { isFinalStep } from '../extensions/lbc-browser/taskParser.js';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('task brain: intent/entities/constraints/checklist/success', () => {
  const u = understandTask('post for me on facebook in the my page about new update, draft only');
  assert.equal(u.intent, 'compose-post');
  assert.equal(u.entities.site, 'Facebook');
  assert.ok(u.constraints.some(c => /Draft only/.test(c)));
  assert.ok(u.constraints.some(c => /approval once/.test(c)));
  assert.ok(u.checklist.length >= 4 && u.checklist.every(c => c.status === 'pending'));
  assert.match(u.successCriteria, /nothing posted until/);
  assert.match(formatUnderstanding(u), /🎯 Goal:/);
  assert.equal(understandTask('drag the card to Done').intent, 'mouse-control');
  assert.equal(understandTask('check my github').entities.url, 'https://github.com');
});

test('understanding sanitize + checklist merge by id/label', () => {
  const base = understandTask('open github and check it');
  const u = sanitizeUnderstanding({ intent: 'inspect', checklist: [
    { id: 'c1', label: base.checklist[0].label, status: 'done' },
    { id: 'x', label: 'New item', status: 'bogus' }], unknowns: ['which repo?'] }, base);
  const merged = mergeChecklist(base.checklist, u.checklist);
  assert.equal(merged[0].status, 'done');
  assert.equal(merged.at(-1).status, 'pending'); // bogus status sanitized
  assert.deepEqual(u.unknowns, ['which repo?']);
  assert.equal(sanitizeUnderstanding(null, base), base);
});

test('mouse path: eased bezier endpoints, duration bounded', () => {
  const pts = mousePath({ x: 0, y: 0 }, { x: 800, y: 400 }, 20);
  assert.deepEqual(pts[0], { x: 0, y: 0 });
  assert.ok(Math.abs(pts.at(-1).x - 800) < 0.01 && Math.abs(pts.at(-1).y - 400) < 0.01);
  assert.ok(mouseDurationMs({ x: 0, y: 0 }, { x: 10, y: 0 }) >= 280);
  assert.ok(mouseDurationMs({ x: 0, y: 0 }, { x: 5000, y: 0 }) <= 1100);
});

test('planner sanitizes mouse steps, clamps coords, final mouseClick gated', () => {
  const steps = sanitizeSteps([
    { type: 'mouseClick', target: 'Post', x: 1500, y: -5, button: 'right', clickCount: 9, finalSubmit: true, label: 'Post' },
    { type: 'mouseDrag', target: 'Card', toTarget: 'Done', toX: 900, toY: 200, label: 'Drag' },
    { type: 'mouseScroll', deltaY: 99999, label: 'Scroll' },
    { type: 'eval', label: 'nope' },
  ]);
  assert.equal(steps.length, 3);
  assert.equal(steps[0].x, 1000); assert.equal(steps[0].y, 0);
  assert.equal(steps[0].clickCount, 3); assert.equal(steps[0].risky, true);
  assert.equal(steps[1].toTarget, 'Done');
  assert.equal(steps[2].deltaY, 4000);
  assert.ok(isMouseStep(steps[0]) && MOUSE_TYPES.includes('mouseHover'));
  assert.equal(isFinalStep({ type: 'mouseClick', target: 'Post' }), true);
  assert.equal(isFinalStep({ type: 'mouseClick', target: 'Create a post', composeOpen: true }), false);
});

test('mouse page fn: visible LBC cursor, events, drag/scroll, safety, no debugger', () => {
  const src = runMouseInPage.toString();
  for (const s of ['lbc-ultra-cursor', 'pointer-events:none', 'PointerEvent', 'contextmenu',
    'dblclick', 'dragstart', 'dragover', 'drop', 'WheelEvent', 'needsApproval',
    'password/payment/code', 'elementFromPoint', 'scrollIntoView'])
    assert.ok(src.includes(s), s);
  const bg = read('extensions/lbc-browser/background.js');
  assert.ok(bg.includes('runMouseInPage') && bg.includes('isMouseStep'));
  const manifest = JSON.parse(read('extensions/lbc-browser/manifest.json'));
  assert.ok(!manifest.permissions.includes('debugger'), 'no scary debugger permission');
});

test('goal loop: organized understanding announced, checklist progress, persisted', async () => {
  const progress = [];
  let round = 0;
  const result = await runGoalLoop('check my github', {
    onProgress: t => progress.push(t),
    observe: async () => ({ title: 'GitHub', url: 'https://github.com', text: 'signed in', elements: [] }),
    plan: async (goal, page, observation) => {
      round++;
      assert.ok(observation.understanding?.checklist?.length, 'planner sees task brain');
      if (round === 1) return { source: 'lbc-ai', reply: 'Checking', steps: [{ type: 'mouseHover', target: 'Profile', label: 'Hover profile' }],
        understanding: { intent: 'inspect', checklist: [{ id: 'c1', label: 'Open/read the right page', status: 'done' }] } };
      return { source: 'lbc-ai', done: true, reply: 'Signed in as LBCinchub', steps: [] };
    },
    execute: async steps => ({ log: steps.map(s => ({ status: 'done', message: s.label })), summary: 'ok' }),
  });
  assert.equal(result.status, 'done');
  assert.ok(progress.some(t => t.includes('🎯 Goal:')));
  assert.ok(progress.some(t => t.includes('🧭 Plan progress: 1/')));
  assert.equal(goalSnapshot(result.state).understanding.checklist[0].status, 'done');
  assert.ok(createGoal('post on facebook').understanding.approvalAtEnd);
});

test('server prompt + wiring + version 2.8.0 everywhere', () => {
  const server = read('base44/functions/lbcExtensionPlan/entry.ts');
  for (const s of ['ORGANIZED BRAIN', 'MOUSE CONTROL', 'mouseDrag', 'understanding', 'taskBrain', 'checklist'])
    assert.ok(server.includes(s), s);
  assert.equal(JSON.parse(read('extensions/lbc-browser/manifest.json')).version, '2.8.0');
  assert.ok(read('extensions/lbc-browser/background.js').includes("VERSION = '2.8.0'"));
  assert.ok(read('extensions/lbc-browser/content.js').includes("VERSION = '2.8.0'"));
  assert.ok(read('extensions/lbc-browser/sidepanel.js').includes('taskBrain: state.understanding'));
  assert.ok(read('extensions/lbc-browser/README.md').includes('2.8.0'));
});
