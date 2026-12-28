// Agent integration: OpenAI LBC Ultra agent is primary for chat /
// research / vision through invokeLbcAi, LBC API is fallback, and the
// agent path cannot bypass citation validation, JSON source
// replacement, or vision diagnostics. Secrets come from server env
// only (mocked Deno.env here); no secret value in code/frontend.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const env = { OPENAI_API_KEY: 'test-openai-key', LBC_API_KEY: 'test-lbc-key' };
globalThis.Deno = { env: { get: (n) => env[n] || '' } };
const { invokeLbcAi } = await import('../base44/shared/lbcAi.ts');

const agentReply = (text) => ({ data: [{ type: 'message', role: 'assistant', phase: 'final_answer', content: [{ type: 'output_text', text }] }] });
function mockFetch({ agentTexts = [], agentFails = false, lbcText = 'LBC fallback answer' } = {}) {
  const calls = { agent: [], lbc: [], search: [] };
  let agentIdx = -1;
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      calls.agent.push([u, opts]);
      if (agentFails) return { ok: false, status: 500, json: async () => ({}) };
      if (opts.method === 'POST') { agentIdx++; return { ok: true, status: 201, json: async () => ({ id: 'sess_1', status: 'in_progress' }) }; }
      if (u.includes('/items')) {
        const text = agentTexts[Math.min(agentIdx, agentTexts.length - 1)] || '';
        return { ok: true, status: 200, json: async () => agentReply(text) };
      }
      return { ok: true, status: 200, json: async () => ({ id: 'sess_1', status: 'idle' }) };
    }
    if (u.includes('lbc-ai-api.vercel.app')) {
      calls.lbc.push([u, opts]);
      return { ok: true, status: 200, json: async () => ({ text: lbcText }) };
    }
    // Hosted live search providers.
    calls.search.push(u);
    if (u.includes('duckduckgo')) return { ok: true, status: 200, body: null, text: async () =>
      '<a class="result__a" href="https://real.example/tires">Winter tire prices Toronto</a><a class="result__snippet" href="https://real.example/tires">winter tire prices Toronto compared</a>' };
    return { ok: true, status: 200, body: null, text: async () => '<rss><channel></channel></rss>' };
  };
  return calls;
}

test('AGENT: chat uses OpenAI agent first, LBC API untouched', async () => {
  const calls = mockFetch({ agentTexts: ['Hello from the agent'] });
  const out = await invokeLbcAi({}, { prompt: 'hi there' });
  assert.equal(out, 'Hello from the agent');
  assert.equal(calls.lbc.length, 0);
  const body = JSON.parse(calls.agent[0][1].body);
  assert.equal(body.agent_id, 'agent_6b3054aefc7c81918c9342859091122b');
});

test('AGENT: failure falls back to LBC API', async () => {
  const calls = mockFetch({ agentFails: true, lbcText: 'LBC fallback answer' });
  const out = await invokeLbcAi({}, { prompt: 'hi there' });
  assert.equal(out, 'LBC fallback answer');
  assert.equal(calls.lbc.length, 1);
});

test('AGENT: research citations validated, invented links stripped', async () => {
  mockFetch({ agentTexts: ['Tires compared. See [Real](https://real.example/tires) and [Fake](https://fake.example/x).'] });
  const out = await invokeLbcAi({}, {
    prompt: 'winter tire prices Toronto', add_context_from_internet: true,
    live_search_query: 'winter tire prices Toronto',
  });
  assert.match(out, /real\.example\/tires/);
  assert.doesNotMatch(out, /fake\.example/);
});

test('AGENT: JSON research sources replaced with fetched sources only', async () => {
  mockFetch({ agentTexts: [JSON.stringify({ answer: 'See [Fake](https://fake.example/x)', sources: [{ title: 'Fake', url: 'https://fake.example/x' }] })] });
  const out = await invokeLbcAi({}, {
    prompt: 'winter tire prices Toronto', add_context_from_internet: true,
    live_search_query: 'winter tire prices Toronto',
    response_json_schema: { type: 'object', properties: { answer: { type: 'string' }, sources: { type: 'array' } } },
  });
  assert.doesNotMatch(JSON.stringify(out), /fake\.example/);
  assert.deepEqual(out.sources, [{ title: 'Winter tire prices Toronto', url: 'https://real.example/tires' }]);
});

test('AGENT: vision denial retries agent, then reports vision status', async () => {
  const calls = mockFetch({ agentTexts: ["I don't see any photo attached.", 'The photo shows a red car.'] });
  let status;
  const out = await invokeLbcAi({}, {
    prompt: 'what is in the photo?', vision_question: 'what is in the photo?',
    inline_images: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
    onVisionStatus: (v) => { status = v; },
  });
  assert.equal(out, 'The photo shows a red car.');
  assert.equal(calls.lbc.length, 0);
  assert.equal(status.vision_used, true);
  assert.equal(status.images, 1);
  assert.equal(status.denial_retry, true);
  assert.equal(status.provider, 'agent');
  assert.equal(status.error_code, null);
  // Per-stage capture: agent denied, denial retry read the photo.
  assert.deepEqual(status.stages.map((s) => [s.stage, s.outcome]), [
    ['agent', 'denied'], ['agent_denial_retry', 'ok'],
  ]);
  // Image went to the agent as input_image, not as prompt text.
  const body = JSON.parse(calls.agent[0][1].body);
  assert.equal(body.input[0].content[0].type, 'input_image');
});

test('AGENT: advice reply about a photo is not treated as denial', async () => {
  const calls = mockFetch({ agentTexts: ['Nice shot. Please upload the photo here to your listing for more views.'] });
  const out = await invokeLbcAi({}, {
    prompt: 'how is this listing photo?', vision_question: 'how is this listing photo?',
    inline_images: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
  });
  assert.match(out, /upload the photo here to your listing/);
  assert.equal(calls.agent.filter(([, o]) => o.method === 'POST').length, 1);
  assert.equal(calls.lbc.length, 0);
});

test('AGENT: extension planner uses agent, media stays LBC API, no frontend secret', () => {
  const planner = read('base44/functions/lbcExtensionPlan/entry.ts');
  assert.match(planner, /invokeOpenAiAgent\(prompt, \{ images: shot \? \[shot\] : \[\]/);
  assert.match(planner, /isVisionDenial\(String\(parsedAgent\.reply/);
  assert.match(planner, /fall back to LBC API/);
  assert.match(planner, /lbc-ai-api\.vercel\.app\/v1\/video/);
  for (const f of ['src/components/privacy/policySections.js', 'extensions/lbc-browser/store/PRIVACY.md']) {
    assert.match(read(f), /OpenAI LBC Ultra agent/, f);
  }
  const src = read('base44/shared/lbcAi.ts') + read('base44/shared/openAiAgent.ts');
  assert.doesNotMatch(src, /sk-[A-Za-z0-9]/);
});
