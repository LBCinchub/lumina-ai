// Photo vision live fail ("Something went wrong", main 5cf4b01):
// agent failure + one unbounded full-payload LBC call that failed/empty
// threw out of invokeLbcAi into chatWithLumina's catch-all 500. The fix:
// bounded timeouts, one compact retry (short prompt, first photo only,
// image_base64 only, balanced tier — the extension planner's screenshot
// shape), then an honest could-not-read reply instead of a throw.
// Also: an agent session ending 'completed' WITH a final answer is a
// success, not a failure that discards the answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const env = { OPENAI_API_KEY: 'test-openai-key', LBC_API_KEY: 'test-lbc-key' };
globalThis.Deno = { env: { get: (n) => env[n] || '' } };
const { invokeLbcAi } = await import('../base44/shared/lbcAi.ts');
const { invokeOpenAiAgent } = await import('../base44/shared/openAiAgent.ts');

const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const agentReply = (text) => ({ data: [{ type: 'message', role: 'assistant', phase: 'final_answer', content: [{ type: 'output_text', text }] }] });

// lbc: array of per-call behaviors: {status, text} | {throw:true}
function mockFetch({ agentFails = true, agentText = '', agentStatus = 'idle', lbc = [] } = {}) {
  const calls = { agent: [], lbc: [] };
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      calls.agent.push([u, opts]);
      if (agentFails) return { ok: false, status: 400, json: async () => ({}) };
      if (opts.method === 'POST') return { ok: true, status: 201, json: async () => ({ id: 'sess_1', status: 'in_progress' }) };
      if (u.includes('/items')) return { ok: true, status: 200, json: async () => agentReply(agentText) };
      return { ok: true, status: 200, json: async () => ({ id: 'sess_1', status: agentStatus }) };
    }
    if (u.includes('lbc-ai-api.vercel.app')) {
      const behavior = lbc[Math.min(calls.lbc.length, lbc.length - 1)] || { status: 200, text: 'LBC answer' };
      calls.lbc.push([u, opts]);
      if (behavior.throw) throw new Error('upstream timeout');
      return { ok: behavior.status < 300, status: behavior.status, json: async () => ({ text: behavior.text || '', error: behavior.error }) };
    }
    throw new Error('unexpected fetch ' + u);
  };
  return calls;
}
const photo = (extra = {}) => ({
  prompt: 'SYSTEM ' + 'history '.repeat(200) + 'what is in this photo?',
  vision_question: 'what is in this photo?',
  inline_images: [IMG],
  ...extra,
});

test('PHOTO FAIL: agent 400 + LBC full 504 -> compact retry answers', async () => {
  const calls = mockFetch({ lbc: [{ status: 504, error: 'upstream timeout' }, { status: 200, text: 'The photo shows a red car.' }] });
  let status;
  const out = await invokeLbcAi({}, photo({ onVisionStatus: (v) => { status = v; } }));
  assert.equal(out, 'The photo shows a red car.');
  assert.equal(calls.lbc.length, 2);
  // Every LBC call is time-bounded now (was: no signal at all).
  for (const [, opts] of calls.lbc) assert.ok(opts.signal instanceof AbortSignal);
  const full = JSON.parse(calls.lbc[0][1].body);
  assert.ok(Array.isArray(full.images) && full.image_base64, 'first call keeps the full shape');
  const compact = JSON.parse(calls.lbc[1][1].body);
  assert.equal(compact.images, undefined, 'compact retry drops the duplicated images array');
  assert.equal(compact.image_base64, IMG.split(',')[1]);
  assert.equal(compact.tier, 'balanced');
  assert.ok(compact.input.length < 600, 'compact retry uses the short vision prompt, not full history');
  assert.match(compact.input, /what is in this photo/);
  assert.deepEqual(status, { vision_used: true, images: 1, denial_retry: true, provider: 'lbc_compact', error_code: null });
});

test('PHOTO FAIL: agent + LBC full + compact all fail -> honest reply, no throw', async () => {
  mockFetch({ lbc: [{ throw: true }, { status: 500, error: 'boom' }] });
  let status;
  const out = await invokeLbcAi({}, photo({ onVisionStatus: (v) => { status = v; } }));
  assert.match(out, /received your photo, but I could not read it/);
  assert.equal(status.provider, 'none');
  assert.match(status.error_code, /lbc_compact_http_500/);
});

test('PHOTO FAIL: LBC ok but empty text -> compact retry, not empty reply', async () => {
  const calls = mockFetch({ lbc: [{ status: 200, text: '' }, { status: 200, text: 'A blue truck.' }] });
  const out = await invokeLbcAi({}, photo());
  assert.equal(out, 'A blue truck.');
  assert.equal(calls.lbc.length, 2);
});

test('PHOTO FAIL: LBC denial -> compact retry (short prompt, first photo only)', async () => {
  const calls = mockFetch({ lbc: [{ status: 200, text: "I don't see any photo attached." }, { status: 200, text: 'A green door.' }] });
  const out = await invokeLbcAi({}, photo());
  assert.equal(out, 'A green door.');
  const compact = JSON.parse(calls.lbc[1][1].body);
  assert.equal(compact.images, undefined);
  assert.ok(compact.input.length < 600);
});

test('PHOTO: agent session completed WITH final answer is success', async () => {
  const calls = mockFetch({ agentFails: false, agentText: 'The photo shows a red car.', agentStatus: 'completed', lbc: [{ status: 200, text: 'should not be used' }] });
  let status;
  const out = await invokeLbcAi({}, photo({ onVisionStatus: (v) => { status = v; } }));
  assert.equal(out, 'The photo shows a red car.');
  assert.equal(calls.lbc.length, 0);
  assert.equal(status.provider, 'agent');
});

test('AGENT: completed with no answer still throws (fallback preserved)', async () => {
  const fetchFn = async (url, opts = {}) => {
    const u = String(url);
    if (opts.method === 'POST') return { ok: true, status: 201, json: async () => ({ id: 's1', status: 'in_progress' }) };
    if (u.includes('/items')) return { ok: true, status: 200, json: async () => ({ data: [] }) };
    return { ok: true, status: 200, json: async () => ({ id: 's1', status: 'completed' }) };
  };
  await assert.rejects(
    () => invokeOpenAiAgent('hi', { config: { key: 'x', agentId: 'a' }, fetchFn, sleep: async () => {} }),
    /completed/);
});

test('NON-VISION: LBC failure still throws (text errors not masked)', async () => {
  mockFetch({ lbc: [{ status: 500, error: 'boom' }] });
  await assert.rejects(() => invokeLbcAi({}, { prompt: 'hello there' }), /boom/);
});

test('CHAT: vision_question sent for file_url photos too; 500 logs + error_code', () => {
  const chat = read('base44/functions/chatWithLumina/entry.ts');
  assert.match(chat, /\.\.\.\(hasPhoto \? \{ vision_question:/);
  assert.match(chat, /console\.error\('chatWithLumina failed:'/);
  assert.match(chat, /error_code: 'chat_failed'/);
});
