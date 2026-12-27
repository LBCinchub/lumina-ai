// Astra connection audit: agent primary everywhere, LBC fallback only,
// env names OPENAI_API_KEY / AGENT_ID, no secrets in code/frontend.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const env = { OPENAI_API_KEY: 'test-openai-key', LBC_API_KEY: 'test-lbc-key', AGENT_ID: 'agent_from_env' };
globalThis.Deno = { env: { get: (n) => env[n] || '' } };
const { openAiAgentConfig, DEFAULT_OPENAI_AGENT_ID } = await import('../base44/shared/openAiAgent.ts');
const { invokeLbcAi } = await import('../base44/shared/lbcAi.ts');

test('config: AGENT_ID env name honored, alias + default + quote-strip', async () => {
  assert.deepEqual(await openAiAgentConfig({ OPENAI_API_KEY: 'k', AGENT_ID: 'agent_a' }), { key: 'k', agentId: 'agent_a' });
  assert.equal((await openAiAgentConfig({ OPENAI_API_KEY: 'k', OPENAI_AGENT_ID: 'agent_b' })).agentId, 'agent_b');
  assert.equal((await openAiAgentConfig({ OPENAI_API_KEY: 'k', AGENT_ID: 'agent_a', OPENAI_AGENT_ID: 'agent_b' })).agentId, 'agent_a');
  assert.equal((await openAiAgentConfig({ OPENAI_API_KEY: ' "k" ', AGENT_ID: "'agent_c'" })).agentId, 'agent_c');
  assert.equal((await openAiAgentConfig({ OPENAI_API_KEY: 'k' })).agentId, DEFAULT_OPENAI_AGENT_ID);
  // Server-secret path (no env arg): AGENT_ID from Deno/secrets.
  assert.deepEqual(await openAiAgentConfig(), { key: 'test-openai-key', agentId: 'agent_from_env' });
});

function mockFetch({ agentFails = false } = {}) {
  const calls = { agent: [], lbc: [] };
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      calls.agent.push([u, opts]);
      if (agentFails) return { ok: false, status: 500, json: async () => ({}) };
      if (opts.method === 'POST') return { ok: true, status: 201, json: async () => ({ id: 's1', status: 'in_progress' }) };
      if (u.includes('/items')) return { ok: true, status: 200, json: async () => ({ data: [{ type: 'message', role: 'assistant', phase: 'final_answer', content: [{ type: 'output_text', text: 'agent answer' }] }] }) };
      return { ok: true, status: 200, json: async () => ({ id: 's1', status: 'idle' }) };
    }
    calls.lbc.push([u, opts]);
    return { ok: true, status: 200, json: async () => ({ text: 'lbc answer' }) };
  };
  return calls;
}

test('chat/search/builder path: agent primary, provider reported, AGENT_ID used', async () => {
  const calls = mockFetch(); let status;
  const out = await invokeLbcAi({}, { prompt: 'hi', agent_timeout_ms: 110000, onProviderStatus: s => { status = s; } });
  assert.equal(out, 'agent answer'); assert.equal(calls.lbc.length, 0);
  assert.deepEqual(status, { provider: 'agent' });
  assert.equal(JSON.parse(calls.agent[0][1].body).agent_id, 'agent_from_env');
});

test('agent failure: LBC fallback only, provider reported', async () => {
  const calls = mockFetch({ agentFails: true }); let status;
  const out = await invokeLbcAi({}, { prompt: 'hi', onProviderStatus: s => { status = s; } });
  assert.equal(out, 'lbc answer'); assert.equal(calls.lbc.length, 1);
  assert.deepEqual(status, { provider: 'lbc' });
});

test('audit: every AI surface routes agent-primary; no InvokeLLM; no frontend secret', () => {
  const surfaces = [
    'base44/functions/chatWithLumina/entry.ts', 'base44/functions/deepSearch/entry.ts',
    'base44/functions/orchestrateBuild/entry.ts', 'base44/functions/generateDocument/entry.ts',
    'base44/shared/userAgents.ts', 'base44/shared/autopilotEngine.ts', 'base44/shared/plugins.ts',
  ];
  for (const f of surfaces) assert.match(read(f), /invokeLbcAi/, f);
  const planner = read('base44/functions/lbcExtensionPlan/entry.ts');
  assert.match(planner, /invokeOpenAiAgent/); assert.match(planner, /provider = 'agent'/);
  assert.match(read('base44/functions/orchestrateBuild/entry.ts'), /agent_timeout_ms: 110000/);
  // Diagnostics must reach the live chat response, not just exist as a hook.
  const chat = read('base44/functions/chatWithLumina/entry.ts');
  assert.match(chat, /onProviderStatus/); assert.match(chat, /provider: providerStatus/);
  const walk = d => fs.readdirSync(new URL('../' + d, import.meta.url), { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
  for (const f of [...walk('base44'), ...walk('src'), ...walk('extensions')]) {
    if (!/\.(ts|js|jsx|json|md)$/.test(f)) continue;
    const src = read(f);
    assert.doesNotMatch(src, /integrations\.Core\.InvokeLLM\(|sk-[A-Za-z0-9]{16,}/, f);
    // Server-side OpenAI callers only: the agent client and the v3
    // extension chat proxy (both read OPENAI_API_KEY from Base44 secrets).
    const openAiServerFiles = ['shared/openAiAgent.ts', 'shared/lbcUltraChatProxy.ts', 'functions/lbcUltraChat/entry.ts'];
    if (!openAiServerFiles.some(x => f.endsWith(x))) assert.doesNotMatch(src, /api\.openai\.com/, f);
    // Secret NAMES in frontend/extension code are a leak risk; docs (.md)
    // naming the server secret are not.
    if ((f.startsWith('src/') || f.startsWith('extensions/')) && !f.endsWith('.md')) assert.doesNotMatch(src, /OPENAI_API_KEY|AGENT_ID/, f);
  }
});
