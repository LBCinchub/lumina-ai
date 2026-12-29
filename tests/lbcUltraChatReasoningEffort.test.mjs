// Regression tests for the gpt-6.3-astra tools / reasoning_effort conflict.
//
// The LBC Ultra Chrome extension sends function tools together with its
// default reasoning_effort ('medium') on every message. gpt-6.3-astra
// rejects that combination in Chat Completions:
//   "On this model, function tools conflict with the default
//    'reasoning_effort' in Chat Completions. For reasoning across tool
//    turns, check whether /v1/responses supports your model and settings."
// The proxy must force reasoning_effort 'none' upstream whenever tools
// are present — dropping the field is NOT enough, because the conflict is
// with the default value — and pass the client's value through otherwise.
// Routing through /v1/responses is deliberately not part of this fix.
//
// Base commit: main @ 931b6c5. These tests FAIL on the unpatched proxy
// and PASS with the fix.

import test from 'node:test';
import assert from 'node:assert/strict';
import { handleLbcUltraChat, buildUpstreamBody } from '../base44/shared/lbcUltraChatProxy.ts';

const TOOLS = [{ type: 'function', function: { name: 'click', parameters: { type: 'object', properties: {} } } }];
const MSGS = [{ role: 'user', content: 'go' }];

test('tools + client reasoning_effort medium -> upstream reasoning_effort is none', () => {
  const body = buildUpstreamBody({ messages: MSGS, tools: TOOLS, reasoning_effort: 'medium' });
  assert.deepEqual(body.tools, TOOLS);
  assert.equal(body.reasoning_effort, 'none');
});

test('tools + no client reasoning_effort -> upstream reasoning_effort is none (the default-value case)', () => {
  const body = buildUpstreamBody({ messages: MSGS, tools: TOOLS });
  assert.deepEqual(body.tools, TOOLS);
  assert.equal(body.reasoning_effort, 'none');
});

test('tools + explicit client reasoning_effort high -> still none', () => {
  const body = buildUpstreamBody({ messages: MSGS, tools: TOOLS, reasoning_effort: 'high' });
  assert.equal(body.reasoning_effort, 'none');
});

test('no tools + client reasoning_effort medium -> value passes through', () => {
  const body = buildUpstreamBody({ messages: MSGS, reasoning_effort: 'medium' });
  assert.equal('tools' in body, false);
  assert.equal(body.reasoning_effort, 'medium');
});

test('no tools + no reasoning_effort -> field absent, nothing forced', () => {
  const body = buildUpstreamBody({ messages: MSGS });
  assert.equal('reasoning_effort' in body, false);
});

test('empty tools array + reasoning_effort medium -> treated as no tools, value passes through', () => {
  const body = buildUpstreamBody({ messages: MSGS, tools: [], reasoning_effort: 'medium' });
  assert.equal('tools' in body, false);
  assert.equal(body.reasoning_effort, 'medium');
});

test('end-to-end: extension-style request (tools + medium) sends reasoning_effort none upstream', async () => {
  let sent;
  const fetchFn = async (url, opts) => {
    sent = JSON.parse(opts.body);
    return Response.json({ id: 'chatcmpl-1', choices: [] });
  };
  const req = new Request('https://lbchub.site/functions/lbcUltraChat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef',
      Authorization: 'Bearer lbchub-session-token',
    },
    body: JSON.stringify({ model: 'gpt-6.3-astra', messages: MSGS, tools: TOOLS, reasoning_effort: 'medium' }),
  });
  const res = await handleLbcUltraChat(req, {
    authenticate: async () => ({ id: 'user_1' }),
    apiKey: 'server-secret',
    fetchFn,
  });
  assert.equal(res.status, 200);
  assert.deepEqual(sent.tools, TOOLS);
  assert.equal(sent.reasoning_effort, 'none');
});
