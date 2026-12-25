import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs';
import { parseIntent, resolveSite, fixTypos } from '../extensions/lbc-browser/taskParser.js';
import { summarizePage, formatSummary, localAnswer } from '../extensions/lbc-browser/summary.js';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// Exact failing phrases from the user's v2.0.1 transcript (2026-12-24).
test('transcript failures now converse / open / read, never refuse', () => {
  for (const q of ['CHECK HOW WE CAN IMPROVE LBC ULTRA', 'what we cab improve here', 'how can we improve this?', 'what is this page about'])
    assert.equal(parseIntent(q).kind, 'converse', q);
  assert.equal(parseIntent('open lbc ultra').steps[0].url, 'https://lbchub.site');
  assert.equal(parseIntent('open LBC Hub').steps[0].url, 'https://lbchub.site');
  assert.equal(parseIntent('I DID SIGN IN CHECK MY BROWSER').kind, 'task');
  assert.equal(parseIntent('check my browser').steps[0].type, 'read');
  assert.equal(parseIntent('read this page').steps[0].summarize, true);
  assert.equal(fixTypos('what we cab chek'), 'what we can check');
  assert.equal(resolveSite('githb').url, 'https://github.com');
  assert.equal(resolveSite('facebok').url, 'https://www.facebook.com');
  assert.equal(parseIntent('open my bank').kind, 'clarify'); // never guess a bank
  assert.ok(!JSON.stringify(parseIntent('how can we improve LBC Ultra')).match(/google\.com\/search|don't want to guess/i));
});
test('read summarizes instead of dumping raw GitHub text', () => {
  const page = { title: 'GitHub', url: 'https://github.com/', text: 'Skip to content Dashboard Type / to search LBCinchub Top repositories LBCinchub/cybershield-defender LBCinchub/lbc-auto LBCinchub/lumina-ai Pull requests Extension v2 LBCinchub/lumina-ai#44 Your main branch isn\'t protected Protect this branch ' + 'x '.repeat(500) };
  const out = formatSummary(page);
  assert.ok(out.length < 900, 'summary is short: ' + out.length);
  assert.match(out, /Repositories visible/); assert.match(out, /not protected/);
  assert.ok(!out.includes('Skip to content'));
  const ans = localAnswer('how can we improve LBC Ultra', page);
  assert.match(ans, /Ways to improve/); assert.match(ans, /protect the main branch/i);
  assert.ok(summarizePage(page).bullets.length <= 6);
});
test('panel: converse via planner, summary display, mic no-loop', () => {
  const sp = read('extensions/lbc-browser/sidepanel.js');
  for (const k of ["intent.kind === 'converse'", 'planTask(textForAI, page', 'localAnswer(text, page)',
                   'formatSummary(r.result)', 'formatSummary(page)', 'Allow microphone', 'allowMic',
                   'chrome://settings/content/microphone', "e.error === 'no-speech'", 'listening'])
    assert.ok(sp.includes(k), k);
  assert.ok(!sp.includes('p.text.slice(0, 2000)'), 'no raw dump');
  assert.ok(!sp.includes("add('🎤 Mic blocked"), 'no generic blocked loop message');
  const fn = read('base44/functions/lbcExtensionPlan/entry.ts');
  assert.match(fn, /Conversational\/opinion/); assert.match(fn, /LBC Ultra\/Hub\/AI/);
  assert.equal(JSON.parse(read('extensions/lbc-browser/manifest.json')).version, '2.8.0');
});
