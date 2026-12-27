// Photo vision live fail ("Something went wrong", main 5cf4b01):
// agent failure + one unbounded full-payload LBC call that failed/empty
// threw out of invokeLbcAi into chatWithLumina's catch-all 500. The fix:
// bounded timeouts, one compact retry (short prompt, first photo only,
// image_base64 only, balanced tier — the extension planner's screenshot
// shape), then an honest could-not-read reply instead of a throw.
// Also: an agent session ending 'completed' WITH a final answer is a
// success, not a failure that discards the answer. Reviewer send-back:
// failed/cancelled/etc. must throw to fallback even when text is present
// (that text is commentary), and commentary-phase text is never an
// answer at any status. Stages share one overall deadline.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const env = { OPENAI_API_KEY: 'test-openai-key', LBC_API_KEY: 'test-lbc-key' };
globalThis.Deno = { env: { get: (n) => env[n] || '' } };
const { invokeLbcAi, stageTimeout, VISION_OVERALL_DEADLINE_MS } = await import('../base44/shared/lbcAi.ts');
const { invokeOpenAiAgent, extractAgentText } = await import('../base44/shared/openAiAgent.ts');

const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const agentReply = (text, phase = 'final_answer') => ({ data: [{ type: 'message', role: 'assistant', ...(phase ? { phase } : {}), content: [{ type: 'output_text', text }] }] });

// lbc: array of per-call behaviors: {status, text} | {throw:true}
function mockFetch({ agentFails = true, agentText = '', agentStatus = 'idle', agentPhase = 'final_answer', lbc = [] } = {}) {
  const calls = { agent: [], lbc: [] };
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      calls.agent.push([u, opts]);
      if (agentFails) return { ok: false, status: 400, json: async () => ({}) };
      if (opts.method === 'POST') return { ok: true, status: 201, json: async () => ({ id: 'sess_1', status: 'in_progress' }) };
      if (u.includes('/items')) return { ok: true, status: 200, json: async () => agentReply(agentText, agentPhase) };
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

test('REVIEWER: failed/cancelled/expired/requires_action with commentary -> LBC fallback, never commentary', async () => {
  for (const agentStatus of ['failed', 'cancelled', 'expired', 'requires_action']) {
    const calls = mockFetch({ agentFails: false, agentStatus, agentPhase: 'commentary',
      agentText: 'Let me look at that photo for you…', lbc: [{ status: 200, text: 'LBC saw a red car.' }] });
    const out = await invokeLbcAi({}, photo());
    assert.equal(out, 'LBC saw a red car.', agentStatus);
    assert.equal(calls.lbc.length, 1, agentStatus);
  }
});

test('REVIEWER: failed/cancelled throw even with final_answer text present', async () => {
  for (const agentStatus of ['failed', 'cancelled']) {
    mockFetch({ agentFails: false, agentStatus, agentPhase: 'final_answer',
      agentText: 'Partial answer from a dead session', lbc: [{ status: 200, text: 'LBC fallback answer.' }] });
    assert.equal(await invokeLbcAi({}, photo()), 'LBC fallback answer.', agentStatus);
  }
});

test('REVIEWER: completed/idle with commentary only -> fallback; completed unphased -> returns', async () => {
  for (const agentStatus of ['completed', 'idle']) {
    mockFetch({ agentFails: false, agentStatus, agentPhase: 'commentary',
      agentText: 'Working on it…', lbc: [{ status: 200, text: 'LBC fallback answer.' }] });
    assert.equal(await invokeLbcAi({}, photo()), 'LBC fallback answer.', agentStatus);
  }
  const calls = mockFetch({ agentFails: false, agentStatus: 'completed', agentPhase: '',
    agentText: 'Legacy unphased answer: a red car.', lbc: [{ status: 200, text: 'unused' }] });
  assert.equal(await invokeLbcAi({}, photo()), 'Legacy unphased answer: a red car.');
  assert.equal(calls.lbc.length, 0);
  // Commentary is excluded at extraction too; final wins over commentary.
  assert.equal(extractAgentText(agentReply('Working on it…', 'commentary')), '');
  assert.equal(extractAgentText({ data: [
    { type: 'message', role: 'assistant', phase: 'commentary', content: [{ type: 'output_text', text: 'Looking…' }] },
    { type: 'message', role: 'assistant', phase: 'final_answer', content: [{ type: 'output_text', text: 'A red car.' }] },
  ] }), 'A red car.');
});

test('DEADLINE: stageTimeout budgets cap/remaining/reserve and skips when starved', () => {
  assert.equal(VISION_OVERALL_DEADLINE_MS, 95000);
  assert.equal(stageTimeout(40000, 95000, 20000), 40000);
  assert.equal(stageTimeout(40000, 50000, 20000), 30000);
  assert.equal(stageTimeout(30000, 21000, 20000), 0);
  assert.equal(stageTimeout(30000, 2500), 0);
  assert.equal(stageTimeout(30000, 10000), 10000);
});

test('DEADLINE: tiny overall budget skips agent + full stages, compact still answers', async () => {
  const calls = mockFetch({ agentFails: false, agentStatus: 'idle',
    agentText: "I don't see any photo attached.", lbc: [{ status: 200, text: 'LBC saw a red car.' }] });
  const out = await invokeLbcAi({}, photo({ overall_timeout_ms: 4000 }));
  assert.equal(out, 'LBC saw a red car.');
  // Reserve budgeting: with 4s total, agent (20s reserve) and LBC-full
  // (15s reserve) are skipped rather than stacking past the deadline;
  // the one call made is the compact retry.
  assert.equal(calls.agent.filter(([, o]) => o.method === 'POST').length, 0);
  assert.equal(calls.lbc.length, 1);
  assert.equal(JSON.parse(calls.lbc[0][1].body).images, undefined);
});

test('REBASE #78: provider diagnostics stay in sync (compact = lbc, vision = lbc_compact)', async () => {
  mockFetch({ lbc: [{ status: 504, error: 'upstream timeout' }, { status: 200, text: 'The photo shows a red car.' }] });
  let vision, provider;
  const out = await invokeLbcAi({}, photo({
    onVisionStatus: (v) => { vision = v; },
    onProviderStatus: (v) => { provider = v; },
  }));
  assert.equal(out, 'The photo shows a red car.');
  assert.equal(vision.provider, 'lbc_compact');
  assert.deepEqual(provider, { provider: 'lbc' });
  // Chat wiring keeps PR #78 provider field alongside vision.
  const chat = read('base44/functions/chatWithLumina/entry.ts');
  assert.match(chat, /onProviderStatus/);
  assert.match(chat, /provider: providerStatus/);
});

test('REBASE #78: agent_timeout_ms caps agent + denial retry (no 60s default), deadline still wins', async () => {
  // Session 1 answers with a vision denial; the denial-retry session
  // hangs. With agent_timeout_ms=1500 both stages must be bounded by
  // ~1.5s (retry: min(30s, agent cap)), not the 60s agent default,
  // then the LBC fallback answers.
  let sessions = 0;
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      if (opts.method === 'POST' && !u.includes('/events')) { sessions += 1; return { ok: true, status: 201, json: async () => ({ id: 'sess_' + sessions, status: 'in_progress' }) }; }
      if (u.includes('/items')) return { ok: true, status: 200, json: async () => (u.includes('sess_1') ? agentReply("I don't see any photo attached.") : { data: [] }) };
      return { ok: true, status: 200, json: async () => ({ id: 'x', status: u.includes('sess_1') ? 'idle' : 'in_progress' }) };
    }
    if (u.includes('lbc-ai-api.vercel.app')) return { ok: true, status: 200, json: async () => ({ text: 'LBC saw a red car.' }) };
    throw new Error('unexpected fetch ' + u);
  };
  let provider;
  const started = Date.now();
  const out = await invokeLbcAi({}, photo({ agent_timeout_ms: 1500, onProviderStatus: (v) => { provider = v; } }));
  const elapsed = Date.now() - started;
  assert.equal(out, 'LBC saw a red car.');
  assert.equal(sessions, 2, 'denial retry was attempted');
  assert.ok(elapsed < 6000, `bounded by agent_timeout_ms, took ${elapsed}ms`);
  assert.deepEqual(provider, { provider: 'lbc' });
});
