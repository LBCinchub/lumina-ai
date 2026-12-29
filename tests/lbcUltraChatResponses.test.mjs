// Translation tests for the /v1/responses routing of tool requests.
//
// Chat Completions does not support function calling with gpt-6.3-astra
// at all, so the proxy sends tool requests to POST /v1/responses and
// translates the response back into Chat Completions shape for the
// extension. These tests cover the translation both ways (request and
// response, including streaming), the removal of the wrong 'none'
// forcing from PR #87, the reasoning_effort clamping, and the unchanged
// no-tools path.
//
// Reasoning-item replay: the proxy deliberately does NOT replay
// Responses `reasoning` items on later turns (it is stateless and the
// extension keeps Chat Completions-shaped history, so reasoning items
// have no channel back). That choice is covered here only by the fact
// that a reasoning item in a Responses payload is ignored when the
// payload is translated back (see the text-answer test below).

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleLbcUltraChat, buildUpstreamBody, translateChatBodyToResponsesBody,
  translateResponsesToChatCompletion, translateResponsesSseText,
  requestNeedsResponses, clampReasoningEffort,
  LBC_ULTRA_MODEL, MAX_TOKENS_CAP, UPSTREAM_RESPONSES_URL, UPSTREAM_CHAT_COMPLETIONS_URL,
} from '../base44/shared/lbcUltraChatProxy.ts';

const EXT = 'chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef';
const req = (body) => new Request('https://lbchub.site/functions/lbcUltraChat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: EXT, Authorization: 'Bearer lbchub-session-token' },
  body: JSON.stringify(body),
});
const signedIn = async () => ({ id: 'user_1', email: 'user@example.com' });

const TOOLS = [
  { type: 'function', function: { name: 'get_weather', description: 'Get the weather', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] }, strict: true } },
  { type: 'function', function: { name: 'click', parameters: { type: 'object', properties: {} } } },
];

// Parse a Chat Completions SSE body into its JSON chunk objects (and the
// '[DONE]' terminator) in order.
function parseChatSse(sseText) {
  return sseText.split('\n\n').filter(Boolean).map((block) => {
    const line = block.split('\n').find((l) => l.startsWith('data:'));
    const data = line.slice(5).trim();
    return data === '[DONE]' ? '[DONE]' : JSON.parse(data);
  });
}

// Build a Responses SSE text body from event objects.
function responsesSse(events) {
  return events.map((e) => `data: ${JSON.stringify(e)}`).join('\n\n') + '\n\n';
}

const TEXT_EVENTS = [
  { type: 'response.created', response: { id: 'resp-2', model: 'gpt-6.3-astra', created_at: 1700000300 } },
  { type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: 'msg_1', role: 'assistant', content: [] } },
  { type: 'response.output_text.delta', item_id: 'msg_1', output_index: 0, content_index: 0, delta: 'Hel' },
  { type: 'response.output_text.delta', item_id: 'msg_1', output_index: 0, content_index: 0, delta: 'lo' },
  { type: 'response.output_text.done', item_id: 'msg_1', output_index: 0, content_index: 0, text: 'Hello' },
  { type: 'response.completed', response: { id: 'resp-2', model: 'gpt-6.3-astra', created_at: 1700000300, status: 'completed', usage: { input_tokens: 7, output_tokens: 2, total_tokens: 9 } } },
];

const TOOL_EVENTS = [
  { type: 'response.created', response: { id: 'resp-3', model: 'gpt-6.3-astra', created_at: 1700000400 } },
  { type: 'response.output_item.added', output_index: 0, item: { type: 'function_call', id: 'fc_1', call_id: 'call_5', name: 'click', arguments: '' } },
  { type: 'response.function_call_arguments.delta', item_id: 'fc_1', output_index: 0, delta: '{"selector":"' },
  { type: 'response.function_call_arguments.delta', item_id: 'fc_1', output_index: 0, delta: '"#login"}' },
  { type: 'response.function_call_arguments.done', item_id: 'fc_1', output_index: 0, arguments: '{"selector":"#login"}' },
  { type: 'response.completed', response: { id: 'resp-3', model: 'gpt-6.3-astra', created_at: 1700000400, status: 'completed', usage: { input_tokens: 9, output_tokens: 4, total_tokens: 13 } } },
];

test('request translation: tools flatten, tool_choice object form flattens, effort and max tokens carry over', () => {
  const chatBody = buildUpstreamBody({
    messages: [{ role: 'user', content: 'weather in Ottawa?' }],
    tools: TOOLS,
    tool_choice: { type: 'function', function: { name: 'get_weather' } },
    reasoning_effort: 'high',
    max_completion_tokens: 999999,
    stream: false,
  });
  const body = translateChatBodyToResponsesBody(chatBody);
  assert.equal(body.model, LBC_ULTRA_MODEL);
  assert.deepEqual(body.tools, [
    { type: 'function', name: 'get_weather', description: 'Get the weather', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] }, strict: true },
    { type: 'function', name: 'click', parameters: { type: 'object', properties: {} } },
  ]);
  assert.deepEqual(body.tool_choice, { type: 'function', name: 'get_weather' });
  assert.deepEqual(body.reasoning, { effort: 'high' });
  assert.equal(body.max_output_tokens, MAX_TOKENS_CAP);
  assert.equal(body.stream, false);
  assert.equal('temperature' in body, false);
});

test('request translation: multi-turn tool history converts in order', () => {
  const chatBody = buildUpstreamBody({
    messages: [
      { role: 'system', content: 'You are a browser agent.' },
      { role: 'user', content: 'Click the login button.' },
      { role: 'assistant', content: 'On it.', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'click', arguments: '{"selector":"#login"}' } }] },
      { role: 'tool', tool_call_id: 'call_1', content: '{"ok":true}' },
      { role: 'user', content: 'Now what do you see?' },
    ],
    tools: TOOLS,
  });
  const body = translateChatBodyToResponsesBody(chatBody);
  assert.deepEqual(body.input, [
    { role: 'system', content: 'You are a browser agent.' },
    { role: 'user', content: 'Click the login button.' },
    { role: 'assistant', content: [{ type: 'output_text', text: 'On it.' }] },
    { type: 'function_call', call_id: 'call_1', name: 'click', arguments: '{"selector":"#login"}' },
    { type: 'function_call_output', call_id: 'call_1', output: '{"ok":true}' },
    { role: 'user', content: 'Now what do you see?' },
  ]);
});

test('request translation: image content parts become input_image items', () => {
  const chatBody = buildUpstreamBody({
    messages: [{ role: 'user', content: [
      { type: 'text', text: 'What is in this screenshot?' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } },
    ] }],
    tools: TOOLS,
  });
  const body = translateChatBodyToResponsesBody(chatBody);
  assert.deepEqual(body.input, [
    { role: 'user', content: [
      { type: 'input_text', text: 'What is in this screenshot?' },
      { type: 'input_image', image_url: 'data:image/png;base64,AAA' },
    ] },
  ]);
});

test('request translation: response_format json_object and json_schema map to text.format', () => {
  const jsonObject = translateChatBodyToResponsesBody(buildUpstreamBody({
    messages: [{ role: 'user', content: 'x' }], tools: TOOLS, response_format: { type: 'json_object' },
  }));
  assert.deepEqual(jsonObject.text, { format: { type: 'json_object' } });
  const schema = { type: 'object', properties: { city: { type: 'string' } } };
  const jsonSchema = translateChatBodyToResponsesBody(buildUpstreamBody({
    messages: [{ role: 'user', content: 'x' }], tools: TOOLS,
    response_format: { type: 'json_schema', json_schema: { name: 'weather', schema, strict: true } },
  }));
  assert.deepEqual(jsonSchema.text, { format: { type: 'json_schema', name: 'weather', schema, strict: true } });
});

test('request translation: sampling knobs, seed and parallel_tool_calls are dropped on the Responses route', () => {
  const body = translateChatBodyToResponsesBody(buildUpstreamBody({
    messages: [{ role: 'user', content: 'x' }], tools: TOOLS,
    temperature: 0.2, top_p: 0.9, frequency_penalty: 0.5, presence_penalty: 0.5,
    seed: 42, parallel_tool_calls: false,
  }));
  for (const key of ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'seed', 'parallel_tool_calls']) {
    assert.equal(key in body, false, `${key} should be dropped`);
  }
});

test('routing decision: tools, tool_calls in history, or tool results all need Responses', () => {
  assert.equal(requestNeedsResponses({ messages: [{ role: 'user', content: 'x' }] }), false);
  assert.equal(requestNeedsResponses({ messages: [{ role: 'user', content: 'x' }], tools: TOOLS }), true);
  assert.equal(requestNeedsResponses({ messages: [{ role: 'user', content: 'x' }], tools: [] }), false);
  assert.equal(requestNeedsResponses({ messages: [
    { role: 'assistant', tool_calls: [{ id: 'c1', function: { name: 'click', arguments: '{}' } }] },
  ] }), true);
  assert.equal(requestNeedsResponses({ messages: [{ role: 'tool', tool_call_id: 'c1', content: 'ok' }] }), true);
});

test('response translation: text answer becomes a Chat completion with usage mapped (reasoning items ignored)', () => {
  const out = translateResponsesToChatCompletion({
    id: 'resp-9', object: 'response', created_at: 1700000100, status: 'completed', model: 'gpt-6.3-astra',
    output: [
      { type: 'reasoning', id: 'rs_1', summary: [] },
      { type: 'message', id: 'msg_1', role: 'assistant', content: [{ type: 'output_text', text: 'Hello ' }, { type: 'output_text', text: 'there' }] },
    ],
    usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15, output_tokens_details: { reasoning_tokens: 3 } },
  });
  assert.equal(out.object, 'chat.completion');
  assert.equal(out.id, 'resp-9');
  assert.equal(out.created, 1700000100);
  assert.equal(out.choices[0].message.content, 'Hello there');
  assert.equal(out.choices[0].finish_reason, 'stop');
  assert.equal(out.usage.prompt_tokens, 10);
  assert.equal(out.usage.completion_tokens, 5);
  assert.equal(out.usage.total_tokens, 15);
  assert.deepEqual(out.usage.completion_tokens_details, { reasoning_tokens: 3 });
});

test('response translation: function_call output becomes Chat tool_calls with finish_reason tool_calls', () => {
  const out = translateResponsesToChatCompletion({
    id: 'resp-10', object: 'response', created_at: 1700000200, status: 'completed', model: 'gpt-6.3-astra',
    output: [
      { type: 'message', id: 'msg_2', role: 'assistant', content: [{ type: 'output_text', text: '' }] },
      { type: 'function_call', id: 'fc_1', call_id: 'call_7', name: 'click', arguments: '{"selector":"#login"}', status: 'completed' },
    ],
    usage: { input_tokens: 20, output_tokens: 8, total_tokens: 28 },
  });
  assert.equal(out.choices[0].finish_reason, 'tool_calls');
  assert.deepEqual(out.choices[0].message.tool_calls, [
    { id: 'call_7', type: 'function', function: { name: 'click', arguments: '{"selector":"#login"}' } },
  ]);
});

test('response translation: incomplete status becomes finish_reason length', () => {
  const out = translateResponsesToChatCompletion({
    id: 'resp-11', object: 'response', created_at: 1, status: 'incomplete', model: 'gpt-6.3-astra',
    incomplete_details: { reason: 'max_output_tokens' },
    output: [{ type: 'message', id: 'msg_3', role: 'assistant', content: [{ type: 'output_text', text: 'partial' }] }],
    usage: { input_tokens: 5, output_tokens: 5, total_tokens: 10 },
  });
  assert.equal(out.choices[0].finish_reason, 'length');
  assert.equal(out.choices[0].message.content, 'partial');
});

test('stream translation: Responses text SSE becomes Chat SSE chunks ending in [DONE]', () => {
  const chunks = parseChatSse(translateResponsesSseText(responsesSse(TEXT_EVENTS)));
  assert.equal(chunks.at(-1), '[DONE]');
  const deltas = chunks.filter((c) => c !== '[DONE]');
  assert.equal(deltas[0].choices[0].delta.role, 'assistant');
  assert.equal(deltas[1].choices[0].delta.content, 'Hel');
  assert.equal(deltas[2].choices[0].delta.content, 'lo');
  const last = deltas.at(-1);
  assert.equal(last.choices[0].finish_reason, 'stop');
  assert.equal(last.usage.prompt_tokens, 7);
  assert.equal(last.usage.total_tokens, 9);
  for (const c of deltas) {
    assert.equal(c.object, 'chat.completion.chunk');
    assert.equal(c.id, 'resp-2');
    assert.equal(c.model, 'gpt-6.3-astra');
  }
});

test('stream translation: Responses function-call SSE becomes Chat tool_calls chunks', () => {
  const chunks = parseChatSse(translateResponsesSseText(responsesSse(TOOL_EVENTS))).filter((c) => c !== '[DONE]');
  const toolChunks = chunks.filter((c) => c.choices[0].delta.tool_calls);
  assert.equal(toolChunks.length, 3);
  assert.deepEqual(toolChunks[0].choices[0].delta.tool_calls, [
    { index: 0, id: 'call_5', type: 'function', function: { name: 'click', arguments: '' } },
  ]);
  assert.equal(toolChunks[1].choices[0].delta.tool_calls[0].function.arguments, '{"selector":"');
  assert.equal(toolChunks[2].choices[0].delta.tool_calls[0].function.arguments, '"#login"}');
  const last = chunks.at(-1);
  assert.equal(last.choices[0].finish_reason, 'tool_calls');
});

test('stream translation: a stream cut off mid-response still closes with finish_reason and [DONE]', () => {
  const cut = responsesSse(TEXT_EVENTS.slice(0, 3));
  const chunks = parseChatSse(translateResponsesSseText(cut));
  assert.equal(chunks.at(-1), '[DONE]');
  assert.equal(chunks.at(-2).choices[0].finish_reason, 'stop');
});

test('streaming end-to-end: tool request with stream:true hits /v1/responses and returns translated Chat SSE', async () => {
  const fetchFn = async (url, opts) => {
    assert.equal(url, UPSTREAM_RESPONSES_URL);
    const sent = JSON.parse(opts.body);
    assert.equal(sent.stream, true);
    return new Response(responsesSse(TEXT_EVENTS), { headers: { 'Content-Type': 'text/event-stream' } });
  };
  const res = await handleLbcUltraChat(req({
    messages: [{ role: 'user', content: 'hi' }], tools: TOOLS, stream: true,
  }), { authenticate: signedIn, apiKey: 'k', fetchFn });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const chunks = parseChatSse(await res.text());
  assert.equal(chunks.at(-1), '[DONE]');
  const text = chunks.filter((c) => c !== '[DONE]').map((c) => c.choices[0].delta.content || '').join('');
  assert.equal(text, 'Hello');
});

test('routing end-to-end: a history-only tool turn (no tools array) still uses /v1/responses', async () => {
  let seenUrl;
  const fetchFn = async (url) => {
    seenUrl = url;
    return Response.json({
      id: 'resp-1', object: 'response', created_at: 1, status: 'completed', model: LBC_ULTRA_MODEL,
      output: [], usage: { input_tokens: 1, output_tokens: 0, total_tokens: 1 },
    });
  };
  const res = await handleLbcUltraChat(req({
    messages: [
      { role: 'user', content: 'click it' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'call_9', type: 'function', function: { name: 'click', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: 'call_9', content: 'clicked' },
      { role: 'user', content: 'thanks' },
    ],
  }), { authenticate: signedIn, apiKey: 'k', fetchFn });
  assert.equal(res.status, 200);
  assert.equal(seenUrl, UPSTREAM_RESPONSES_URL);
});

test('no-tools path: Chat Completions URL, request passes through, upstream JSON passes through', async () => {
  let seen;
  const payload = { id: 'chatcmpl-9', choices: [{ message: { role: 'assistant', content: 'hey' } }] };
  const fetchFn = async (url, opts) => { seen = { url, opts }; return Response.json(payload); };
  const res = await handleLbcUltraChat(req({
    messages: [{ role: 'user', content: 'hi' }], reasoning_effort: 'low', temperature: 0.5,
  }), { authenticate: signedIn, apiKey: 'k', fetchFn });
  assert.equal(res.status, 200);
  assert.equal(seen.url, UPSTREAM_CHAT_COMPLETIONS_URL);
  const sent = JSON.parse(seen.opts.body);
  assert.equal(sent.reasoning_effort, 'low');
  assert.equal(sent.temperature, 0.5);
  assert.equal('tools' in sent, false);
  assert.deepEqual(await res.json(), payload);
});

test('reasoning_effort clamping: valid values pass through, none and unknown values become medium', () => {
  assert.equal(clampReasoningEffort('low'), 'low');
  assert.equal(clampReasoningEffort('medium'), 'medium');
  assert.equal(clampReasoningEffort('high'), 'high');
  assert.equal(clampReasoningEffort('xhigh'), 'xhigh');
  assert.equal(clampReasoningEffort('none'), 'medium');
  assert.equal(clampReasoningEffort('NONE'), 'medium');
  assert.equal(clampReasoningEffort('turbo'), 'medium');
  assert.equal(clampReasoningEffort(undefined), undefined);
  assert.equal(clampReasoningEffort(''), undefined);
});

test('the wrong none forcing is gone: no upstream body on either route ever carries reasoning_effort none', async () => {
  const bodies = [];
  const fetchFn = async (url, opts) => {
    bodies.push(JSON.parse(opts.body));
    return Response.json({
      id: 'resp-1', object: 'response', created_at: 1, status: 'completed', model: LBC_ULTRA_MODEL,
      output: [], usage: { input_tokens: 1, output_tokens: 0, total_tokens: 1 },
    });
  };
  await handleLbcUltraChat(req({ messages: [{ role: 'user', content: 'x' }], tools: TOOLS, reasoning_effort: 'none' }), { authenticate: signedIn, apiKey: 'k', fetchFn });
  await handleLbcUltraChat(req({ messages: [{ role: 'user', content: 'x' }], reasoning_effort: 'none' }), { authenticate: signedIn, apiKey: 'k', fetchFn });
  assert.equal(bodies.length, 2);
  for (const b of bodies) {
    assert.notEqual(b.reasoning_effort, 'none');
    assert.notEqual(b.reasoning?.effort, 'none');
    assert.equal(JSON.stringify(b).includes('"none"'), false);
  }
});
