import test from 'node:test'; import assert from 'node:assert';
import {
  handleLbcUltraChat, buildUpstreamBody, modelsList,
  LBC_ULTRA_MODEL, MAX_TOKENS_CAP, UPSTREAM_CHAT_COMPLETIONS_URL, UPSTREAM_RESPONSES_URL,
} from '../base44/shared/lbcUltraChatProxy.ts';

const EXT = 'chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef';
const req = (method, body, headers = {}) => new Request('https://lbchub.site/functions/lbcUltraChat', {
  method,
  headers: { 'Content-Type': 'application/json', Origin: EXT, Authorization: 'Bearer lbchub-session-token', ...headers },
  body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
});
const signedIn = async () => ({ id: 'user_1', email: 'user@example.com' });
const signedOut = async () => null;
const okUpstream = (payload = { id: 'chatcmpl-1', choices: [{ message: { role: 'assistant', content: 'hi' } }] }) =>
  async () => Response.json(payload);

test('model forced, tool requests route to /v1/responses with translated tools, max tokens capped, junk dropped, server key used upstream', async () => {
  let seen;
  const fetchFn = async (url, opts) => {
    seen = { url, opts };
    return Response.json({
      id: 'resp-1', object: 'response', created_at: 1700000000, status: 'completed',
      model: LBC_ULTRA_MODEL,
      output: [{ type: 'message', id: 'msg-1', role: 'assistant', content: [{ type: 'output_text', text: 'hi' }] }],
      usage: { input_tokens: 5, output_tokens: 3, total_tokens: 8 },
    });
  };
  const tools = [{ type: 'function', function: { name: 'click', parameters: { type: 'object', properties: {} } } }];
  const res = await handleLbcUltraChat(req('POST', {
    model: 'some-other-model', messages: [{ role: 'user', content: 'go' }],
    tools, tool_choice: 'auto', max_tokens: 999999,
    temperature: 0.2, api_key: 'client-supplied', user: 'someone', logprobs: true,
  }), { authenticate: signedIn, apiKey: 'server-secret', fetchFn });
  assert.equal(res.status, 200);
  assert.equal(seen.url, UPSTREAM_RESPONSES_URL);
  assert.equal(seen.opts.headers.Authorization, 'Bearer server-secret');
  const sent = JSON.parse(seen.opts.body);
  assert.equal(sent.model, LBC_ULTRA_MODEL);
  // Responses tools are flattened: { type: 'function', name, parameters }.
  assert.deepEqual(sent.tools, [{ type: 'function', name: 'click', parameters: { type: 'object', properties: {} } }]);
  assert.equal(sent.tool_choice, 'auto');
  assert.equal(sent.max_output_tokens, MAX_TOKENS_CAP);
  // Reasoning effort defaults to 'medium' on the Responses route, and
  // sampling knobs have no Responses equivalent for this model: dropped.
  assert.deepEqual(sent.reasoning, { effort: 'medium' });
  assert.equal('temperature' in sent, false);
  assert.equal(sent.stream, false);
  assert.equal('api_key' in sent, false);
  assert.equal('user' in sent, false);
  assert.equal('logprobs' in sent, false);
  assert.equal(res.headers.get('access-control-allow-origin'), EXT);
  // The Responses payload is translated back into Chat Completions shape.
  const out = await res.json();
  assert.equal(out.object, 'chat.completion');
  assert.equal(out.choices[0].message.content, 'hi');
  assert.equal(out.choices[0].finish_reason, 'stop');
  assert.equal(out.usage.prompt_tokens, 5);
  assert.equal(out.usage.total_tokens, 8);
});

test('max_completion_tokens capped and wins over max_tokens', () => {
  const body = buildUpstreamBody({
    messages: [{ role: 'user', content: 'x' }], max_tokens: 100, max_completion_tokens: 999999,
  });
  assert.equal(body.max_completion_tokens, MAX_TOKENS_CAP);
  assert.equal('max_tokens' in body, false);
});

test('signed out -> 401 signed_out, upstream never called (POST and GET)', async () => {
  let called = false;
  const fetchFn = async () => { called = true; return Response.json({}); };
  for (const method of ['POST', 'GET']) {
    const res = await handleLbcUltraChat(
      req(method, method === 'POST' ? { messages: [{ role: 'user', content: 'x' }] } : undefined),
      { authenticate: signedOut, apiKey: 'k', fetchFn });
    assert.equal(res.status, 401);
    const payload = await res.json();
    assert.equal(payload.error.code, 'signed_out');
    assert.match(payload.error.message, /lbchub\.site/);
  }
  // auth.me throwing a 401 is also signed_out, not a 500
  const res = await handleLbcUltraChat(req('GET'), {
    authenticate: async () => { const e = new Error('no'); e.status = 401; throw e; },
    apiKey: 'k', fetchFn,
  });
  assert.equal(res.status, 401);
  assert.equal(called, false);
});

test('GET with auth returns OpenAI-style models list with only the forced model', async () => {
  const res = await handleLbcUltraChat(req('GET'), { authenticate: signedIn, apiKey: 'k', fetchFn: okUpstream() });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), modelsList());
  assert.equal(modelsList().data[0].id, 'gpt-6.3-astra');
});

test('CORS: extension + lbchub.site reflected, other origins not; OPTIONS 204; PUT 405', async () => {
  const deps = { authenticate: signedIn, apiKey: 'k', fetchFn: okUpstream() };
  const pre = await handleLbcUltraChat(req('OPTIONS'), deps);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), EXT);
  const site = await handleLbcUltraChat(req('GET', undefined, { Origin: 'https://lbchub.site' }), deps);
  assert.equal(site.headers.get('access-control-allow-origin'), 'https://lbchub.site');
  const evil = await handleLbcUltraChat(req('GET', undefined, { Origin: 'https://evil.example' }), deps);
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  const put = await handleLbcUltraChat(req('PUT', {}), deps);
  assert.equal(put.status, 405);
  assert.equal((await put.json()).error.code, 'method_not_allowed');
});

test('invalid JSON / missing messages / bad role -> 400 invalid_request', async () => {
  const deps = { authenticate: signedIn, apiKey: 'k', fetchFn: okUpstream() };
  for (const body of ['{nope', {}, { messages: [] }, { messages: [{ role: 'root', content: 'x' }] }]) {
    const res = await handleLbcUltraChat(req('POST', body), deps);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal((await res.json()).error.code, 'invalid_request');
  }
});

test('missing OPENAI_API_KEY -> 503 provider_not_configured, upstream never called', async () => {
  let called = false;
  const res = await handleLbcUltraChat(req('POST', { messages: [{ role: 'user', content: 'x' }] }), {
    authenticate: signedIn, apiKey: async () => '',
    fetchFn: async () => { called = true; return Response.json({}); },
  });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.code, 'provider_not_configured');
  assert.equal(called, false);
});

test('upstream errors shaped: 429 passes through, upstream 401 -> 502 without leaking the key', async () => {
  const body = { messages: [{ role: 'user', content: 'x' }] };
  const rate = await handleLbcUltraChat(req('POST', body), {
    authenticate: signedIn, apiKey: 'server-secret',
    fetchFn: async () => Response.json({ error: { message: 'slow down', code: 'rate_limit_exceeded' } }, { status: 429 }),
  });
  assert.equal(rate.status, 429);
  assert.equal((await rate.json()).error.code, 'rate_limit_exceeded');

  const auth = await handleLbcUltraChat(req('POST', body), {
    authenticate: signedIn, apiKey: 'server-secret',
    fetchFn: async () => Response.json({ error: { message: 'Incorrect API key provided' } }, { status: 401 }),
  });
  assert.equal(auth.status, 502);
  const payload = await auth.json();
  assert.equal(payload.error.code, 'upstream_auth_failed');
  assert.equal(JSON.stringify(payload).includes('server-secret'), false);
});

test('upstream timeout -> 504, network failure -> 502', async () => {
  const body = { messages: [{ role: 'user', content: 'x' }] };
  const timeout = await handleLbcUltraChat(req('POST', body), {
    authenticate: signedIn, apiKey: 'k',
    fetchFn: async () => { const e = new Error('timed out'); e.name = 'TimeoutError'; throw e; },
  });
  assert.equal(timeout.status, 504);
  assert.equal((await timeout.json()).error.code, 'upstream_timeout');
  const down = await handleLbcUltraChat(req('POST', body), {
    authenticate: signedIn, apiKey: 'k',
    fetchFn: async () => { throw new Error('socket hang up'); },
  });
  assert.equal(down.status, 502);
  assert.equal((await down.json()).error.code, 'upstream_unreachable');
});

test('stream:true passes SSE body and content-type through unbuffered', async () => {
  const sse = 'data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: [DONE]\n\n';
  let sent;
  const res = await handleLbcUltraChat(req('POST', {
    messages: [{ role: 'user', content: 'x' }], stream: true,
  }), {
    authenticate: signedIn, apiKey: 'k',
    fetchFn: async (url, opts) => {
      sent = JSON.parse(opts.body);
      return new Response(sse, { headers: { 'Content-Type': 'text/event-stream' } });
    },
  });
  assert.equal(sent.stream, true);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  assert.equal(res.headers.get('access-control-allow-origin'), EXT);
  assert.equal(await res.text(), sse);
});

test('body over the 2 MB cap -> 413 request_too_large, upstream never called', async () => {
  const { MAX_BODY_BYTES } = await import('../base44/shared/lbcUltraChatProxy.ts');
  let called = false;
  const big = JSON.stringify({ messages: [{ role: 'user', content: 'x'.repeat(MAX_BODY_BYTES) }] });
  const res = await handleLbcUltraChat(req('POST', big), {
    authenticate: async () => ({ id: 'user_big' }), apiKey: 'k',
    fetchFn: async () => { called = true; return Response.json({}); },
  });
  assert.equal(res.status, 413);
  assert.equal((await res.json()).error.code, 'request_too_large');
  assert.equal(called, false);
});

test('message text caps: per-message and total -> 400, image parts not text-capped', async () => {
  const { MAX_MESSAGE_CONTENT_CHARS, MAX_TOTAL_CONTENT_CHARS } = await import('../base44/shared/lbcUltraChatProxy.ts');
  assert.throws(
    () => buildUpstreamBody({ messages: [{ role: 'user', content: 'x'.repeat(MAX_MESSAGE_CONTENT_CHARS + 1) }] }),
    /character limit/,
  );
  const chunk = 'x'.repeat(MAX_MESSAGE_CONTENT_CHARS);
  const many = Array.from(
    { length: Math.floor(MAX_TOTAL_CONTENT_CHARS / MAX_MESSAGE_CONTENT_CHARS) + 1 },
    () => ({ role: 'user', content: chunk }),
  );
  assert.throws(() => buildUpstreamBody({ messages: many }), /total limit/);
  // A screenshot part (data URL) is bounded by the body cap, not the text cap.
  const withImage = buildUpstreamBody({
    messages: [{ role: 'user', content: [
      { type: 'text', text: 'look' },
      { type: 'image_url', image_url: { url: `data:image/png;base64,${'A'.repeat(MAX_MESSAGE_CONTENT_CHARS)}` } },
    ] }],
  });
  assert.equal(withImage.messages.length, 1);
});

test('per-user rate limit -> 429 rate_limited with Retry-After; other users and window reset unaffected', async () => {
  const { createRateLimiter } = await import('../base44/shared/lbcUltraChatProxy.ts');
  let now = 1_000_000;
  const rateLimiter = createRateLimiter(2, 60_000, () => now);
  const deps = user => ({
    authenticate: async () => user, apiKey: 'k', fetchFn: okUpstream(), rateLimiter,
  });
  const body = { messages: [{ role: 'user', content: 'x' }] };
  assert.equal((await handleLbcUltraChat(req('POST', body), deps({ id: 'user_rl' }))).status, 200);
  assert.equal((await handleLbcUltraChat(req('POST', body), deps({ id: 'user_rl' }))).status, 200);
  const limited = await handleLbcUltraChat(req('POST', body), deps({ id: 'user_rl' }));
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.code, 'rate_limited');
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  // A different user has their own bucket; GET models is not limited.
  assert.equal((await handleLbcUltraChat(req('POST', body), deps({ id: 'user_other' }))).status, 200);
  assert.equal((await handleLbcUltraChat(req('GET'), deps({ id: 'user_rl' }))).status, 200);
  // After the window passes, the same user can call again.
  now += 60_000;
  assert.equal((await handleLbcUltraChat(req('POST', body), deps({ id: 'user_rl' }))).status, 200);
});
