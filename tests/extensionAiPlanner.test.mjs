import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
import { routeRequest, needsAI } from '../extensions/lbc-browser/taskParser.js';
import { planTask, sanitizeSteps, sanitizeHistory, sanitizeScreenshot } from '../extensions/lbc-browser/planner.js';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// User 2026-12-24: "agent is not doing what i ask him exactly i want ai
// intelligent there" + "see my screen / share screen or browser".
test('non-trivial/vague requests go to AI, exact simple stay local', () => {
  for (const q of [
    'its working just the agent is not doing what i ask him exactly',
    'post for me on facebook in the my page',
    'check my facebook and tell me if anything important',
    'open github and check if any PRs need attention',
    'find the cheapest winter tires and compare them',
    'do the thing we talked about',
    'fix this page', 'help me reply to this', 'what we cab improve here',
    'see my screen and do it', 'look at this and click the right one',
    'check my github', 'sign in to my github',
  ]) assert.equal(needsAI(q), true, q);
  for (const q of ['open github', 'OPEN GIT HUB', 'scroll down', 'read this page',
    'search winter tires Ottawa', 'hey', 'thanks', 'i give u the access',
    'post on facebook saying LBC Network is live'])
    assert.equal(needsAI(q), false, q);
  assert.equal(routeRequest('open my bank').useAI, false); // safety clarify stays local
});
test('planTask sends history+elements+screenshot, returns question/done', async () => {
  let body;
  const fetchFn = async (url, opts) => { body = JSON.parse(opts.body);
    return { ok: true, status: 200, json: async () => ({ reply: 'On it', question: '', done: false,
      steps: [{ type: 'click', target: 'Create a post', x: 500, y: 300, selector: 'div[role=button]', label: 'Open composer', composeOpen: true }] }) }; };
  const shot = 'data:image/jpeg;base64,' + 'A'.repeat(100);
  const p = await planTask('post for me', { title: 'FB', url: 'https://facebook.com', text: 'hi',
    elements: [{ label: 'Create a post', role: 'button', x: 500, y: 300 }] },
    { fetchFn, history: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hey' }, { role: 'evil', text: 'x' }],
      screenshot: shot, localHint: { kind: 'compose' } });
  assert.equal(p.source, 'lbc-ai'); assert.equal(p.steps[0].x, 500); assert.equal(p.steps[0].composeOpen, true);
  assert.equal(body.screenshot, shot); assert.equal(body.history.length, 2);
  assert.equal(body.page.elements[0].label, 'Create a post'); assert.equal(body.localHint.kind, 'compose');
  assert.equal(sanitizeScreenshot('data:text/html;base64,AAAA'), null);
  assert.equal(sanitizeHistory([{ role: 'user', text: 'a' }]).length, 1);
  assert.equal(sanitizeSteps([{ type: 'click', x: 9999, y: -5, label: 'c' }])[0].x, 1000);
});
test('panel: AI-first, history, verify loop, vision opt-in', () => {
  const sp = read('extensions/lbc-browser/sidepanel.js');
  for (const k of ['routeRequest', 'executeAndVerify', "mode: 'verify'", 'pendingQuestion',
    'history: priorHistory', 'visionOn', 'captureScreen', 'stop seeing', 'hasPassword',
    'AI planner unavailable', 'built-in control, not AI', 'openSiteSignIn'])
    assert.ok(sp.includes(k), k);
  const h = read('extensions/lbc-browser/sidepanel.html');
  assert.ok(h.includes('id="vision"')); assert.ok(h.includes('aria-pressed="false"'));
});
test('background: captureVisibleTab, elements, coords, auto lbchub tab', () => {
  const bg = read('extensions/lbc-browser/background.js');
  for (const k of ['captureVisibleTab', 'captureScreen', 'elements: els', 'hasPassword',
    'elementFromPoint', 'ensureSiteTab', "active: false", 'openSiteSignIn', "VERSION = '2.5.0'"])
    assert.ok(bg.includes(k), k);
  assert.ok(!bg.includes('getDisplayMedia'), 'tab capture only, no desktop capture');
});
test('server: history/elements/screenshot, balanced tier, verify mode', () => {
  const fn = read('base44/functions/lbcExtensionPlan/entry.ts');
  for (const k of ['body.history', 'body.page?.elements', 'body.screenshot', "tier: 'balanced'",
    'VERIFY MODE', 'visionUsed', 'image_base64', 'question', 'composeOpen'])
    assert.ok(fn.includes(k), k);
  assert.equal(JSON.parse(read('extensions/lbc-browser/manifest.json')).version, '2.5.0');
});
test('approval only at end: prepare autonomously, ready preview', async () => {
  const { isFinalStep, parseIntent } = await import('../extensions/lbc-browser/taskParser.js');
  assert.equal(isFinalStep({ type: 'click', target: 'Create a post', composeOpen: true }), false);
  assert.equal(isFinalStep({ type: 'click', target: 'Sign in' }), false);
  assert.equal(isFinalStep({ type: 'type', target: 'message', value: 'hi' }), false);
  assert.equal(isFinalStep({ type: 'click', target: 'Post', finalSubmit: true }), true);
  assert.equal(isFinalStep({ type: 'click', target: 'Place order' }), true);
  assert.equal(parseIntent('sign in to my github').steps[1].risky, false);
  const bg = read('extensions/lbc-browser/background.js');
  assert.ok(bg.includes('isFinalStep(step)')); assert.ok(bg.includes('Ready on'));
  assert.ok(read('extensions/lbc-browser/sidepanel.js').includes('Ready preview'));
  assert.ok(read('base44/functions/lbcExtensionPlan/entry.ts').includes('ONE approval at the end'));
});
test('human-paced: delays, mouse/keyboard, one tab, captcha stop, no evasion', () => {
  const bg = read('extensions/lbc-browser/background.js');
  for (const k of ['humanDelay', 'mousemove', 'mousedown', 'KeyboardEvent', 'captcha',
    'Please solve it yourself', 'chrome.tabs.update(tabId', 'NO fingerprint spoofing'])
    assert.ok(bg.includes(k), k);
  assert.ok(!/webdriver|userAgent.*spoof|fingerprint.*spoof.*=|solveCaptcha/i.test(bg.replace('NO fingerprint spoofing','')));
});
test('business profile memory + media post detection', async () => {
  const { parseProfileCommand, mergeProfile, formatProfile, detectMediaPost } =
    await import('../extensions/lbc-browser/profile.js');
  assert.equal(parseProfileCommand('show my business profile').action, 'show');
  assert.equal(parseProfileCommand('forget my business profile').action, 'forget');
  const save = parseProfileCommand('remember my business: LBC Network, products: tires, services: mechanic, brand voice: bold');
  assert.equal(save.action, 'save');
  const p = mergeProfile(null, save.text);
  assert.match(formatProfile(p), /tires/); assert.match(formatProfile(p), /bold/);
  assert.deepEqual(detectMediaPost('make a video and post it on facebook'), { media: 'video', businessUpdate: false });
  assert.equal(detectMediaPost('generate a picture and post').media, 'image');
  assert.equal(detectMediaPost('post a new update about my products').media, 'image');
  assert.equal(detectMediaPost('open github'), null);
  const sp = read('extensions/lbc-browser/sidepanel.js');
  for (const k of ['mediaPostFlow', 'generateMedia', 'PROFILE_KEY', 'pendingProfileFor', 'composeDraft', 'mediaUrl'])
    assert.ok(sp.includes(k), k);
  const fn = read('base44/functions/lbcExtensionPlan/entry.ts');
  for (const k of ['/v1/image', '/v1/video', 'body.profile', 'caption', 'mediaPrompt'])
    assert.ok(fn.includes(k), k);
  assert.ok(read('extensions/lbc-browser/background.js').includes('Media attached'));
});
