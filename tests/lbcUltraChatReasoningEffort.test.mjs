// Corrected regression tests for the gpt-6.3-astra tools / reasoning_effort
// problem.
//
// PR #87 "fixed" it by forcing reasoning_effort 'none' whenever tools were
// present. That was wrong: gpt-6.3-astra rejects 'none' - the live retry
// after publish returned "Unsupported value: 'reasoning_effort' does not
// support 'none' with this model. Supported values are: 'low', 'medium',
// 'high', and 'xhigh'."
//
// The correct fix: Chat Completions does not support function calling with
// this model at all, so tool requests go through /v1/responses instead.
// reasoning_effort is clamped to the values the model accepts ('low' |
// 'medium' | 'high' | 'xhigh') and is never 'none' on either route: a valid
// client value passes through, anything else supplied falls back to the
// default 'medium', and a missing value stays missing on the Chat
// Completions route. The LBC Ultra Chrome extension sends function tools
// together with its default reasoning_effort ('medium') on every message;
// that combination now routes to /v1/responses.
// These tests FAIL on the PR #87 proxy (which forced 'none') and PASS
// with the fix.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleLbcUltraChat, buildUpstreamBody,
  LBC_ULTRA_MODEL, UPSTREAM_RESPONSES_URL,
} from '../base44/shared/lbcUltraChatProxy.ts';

const TOOLS = [{ type: 'function', function: { name: 'click', parameters: { type: 'object', properties: {} } } }];
const MSGS = [{ role: 'user', content: 'go' }];

const EXT = 'chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef';
const req = (body) => new Request('https://lbchub.site/functions/lbcUltraChat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: EXT, Authorization: 'Bearer lbchub-session-token' },
  body: JSON.stringify(body),
});
const signedIn = async () => ({ id: 'user_1', email: 'user@example.com' });
// A Responses-shaped upstream payload with a plain text answer, so the
// handler can translate it back into Chat Completions shape.
const responsesPayload = (text = 'done') => ({
  id: 'resp-1', object: 'response', created_at: 1700000000, status: 'completed',
  model: LBC_ULTRA_MODEL,
  output: [{ type: 'message', id: 'msg-1', role: 'assistant', content: [{ type: 'output_text', text }] }],
  usage: { input_tokens: 4, output_tokens: 2, total_tokens: 6 },
});

test('tools + explicit client reasoning_effort high -> Responses route with effort high, never none', async () => {
  let seen;
  const fetchFn = async (url, opts) => { seen = { url, opts }; return Response.json(responsesPayload()); };
  const res = await handleLbcUltraChat(req({ messages: MSGS, tools: TOOLS, reasoning_effort: 'high' }), { authenticate: signedIn, apiKey: 'k', fetchFn });
  assert.equal(res.status, 200);
  assert.equal(seen.url, UPSTREAM_RESPONSES_URL);
  const sent = JSON.parse(seen.opts.body);
  assert.deepEqual(sent.reasoning, { effort: 'high' });
  assert.equal(JSON.stringify(sent).includes('"none"'), false);
});

test('tools + reasoning_effort none -> clamped to medium on the Responses route', async () => {
  let seen;
  const fetchFn = async (url, opts) => { seen = { url, opts }; return Response.json(responsesPayload()); };
  const res = await handleLbcUltraChat(req({ messages: MSGS, tools: TOOLS, reasoning_effort: 'none' }), { authenticate: signedIn, apiKey: 'k', fetchFn });
  assert.equal(res.status, 200);
  assert.equal(seen.url, UPSTREAM_RESPONSES_URL);
  const sent = JSON.parse(seen.opts.body);
  assert.deepEqual(sent.reasoning, { effort: 'medium' });
});

test('no tools + client reasoning_effort medium -> value passes through', () => {
  const body = buildUpstreamBody({ messages: MSGS, reasoning_effort: 'medium' });
  assert.equal(body.reasoning_effort, 'medium');
  assert.equal('tools' in body, false);
});

test('no tools + reasoning_effort none -> clamped to medium, never sent as none', () => {
  const body = buildUpstreamBody({ messages: MSGS, reasoning_effort: 'none' });
  assert.equal(body.reasoning_effort, 'medium');
});

test('no tools + unknown reasoning_effort -> clamped to medium', () => {
  const body = buildUpstreamBody({ messages: MSGS, reasoning_effort: 'ultra' });
  assert.equal(body.reasoning_effort, 'medium');
});

test('no tools + no reasoning_effort -> field absent, nothing forced', () => {
  const body = buildUpstreamBody({ messages: MSGS });
  assert.equal('reasoning_effort' in body, false);
});

test('empty tools array + reasoning_effort medium -> treated as no tools, value passes through', () => {
  const body = buildUpstreamBody({ messages: MSGS, tools: [], reasoning_effort: 'medium' });
  assert.equal(body.reasoning_effort, 'medium');
  assert.equal('tools' in body, false);
});

test('end-to-end: extension-style request (tools + medium) goes to /v1/responses with effort medium and a translated answer back', async () => {
  let seen;
  const fetchFn = async (url, opts) => { seen = { url, opts }; return Response.json(responsesPayload('ok')); };
  const res = await handleLbcUltraChat(req({
    model: 'gpt-6.3-astra', messages: MSGS,
    tools: TOOLS, tool_choice: 'auto', reasoning_effort: 'medium', stream: false,
  }), { authenticate: signedIn, apiKey: 'k', fetchFn });
  assert.equal(res.status, 200);
  assert.equal(seen.url, UPSTREAM_RESPONSES_URL);
  const sent = JSON.parse(seen.opts.body);
  assert.deepEqual(sent.reasoning, { effort: 'medium' });
  assert.deepEqual(sent.tools, [{ type: 'function', name: 'click', parameters: { type: 'object', properties: {} } }]);
  const out = await res.json();
  assert.equal(out.object, 'chat.completion');
  assert.equal(out.choices[0].message.content, 'ok');
  assert.equal(out.choices[0].finish_reason, 'stop');
});
