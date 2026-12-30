// LBC Ultra OpenAI-compatible chat proxy core — server-side only.
//
// The Nanobrowser fork (LBCinchub/nanobrowser) talks to an
// OpenAI-compatible provider. It points that provider at the
// `lbcUltraChat` Base44 function and the user enters their lbchub.site
// session token (base44_access_token) as the provider "API key", so the
// fork sends `Authorization: Bearer <lbchub session token>` and Base44
// auth (auth.me) decides who may call this. The real OPENAI_API_KEY
// never leaves the server: it is read from Base44 secrets / Deno env in
// the function entry and only ever sent to api.openai.com. Nothing in
// this file logs request bodies, tokens, or keys.
//
// Pure helpers + an injectable handler so tests can mock auth/fetch
// (tests/lbcUltraChat.test.mjs, tests/lbcUltraChatReasoningEffort.test.mjs, tests/lbcUltraChatResponses.test.mjs). The entry file wires real Base44 auth
// and secrets into handleLbcUltraChat.

import { OPENAI_DIRECT_MODEL } from './openAiAgent.ts';

// Single source for the model id (openAiAgent.ts); re-exported under
// the proxy's established name.
export const LBC_ULTRA_MODEL = OPENAI_DIRECT_MODEL;
export const UPSTREAM_CHAT_COMPLETIONS_URL = 'https://api.openai.com/v1/chat/completions';
export const UPSTREAM_RESPONSES_URL = 'https://api.openai.com/v1/responses';
export const VALID_REASONING_EFFORTS = ['low', 'medium', 'high', 'xhigh'];
export const DEFAULT_REASONING_EFFORT = 'medium';
export const MAX_TOKENS_CAP = 8192;
export const MAX_MESSAGES = 2000;
export const MAX_TOOLS = 128;
// Request-size caps. The raw body is capped while it is read (streamed, so an
// oversize body is refused without buffering it whole); message *text* is
// capped per message and in total. Image parts (screenshots as data URLs)
// are not text-capped — the 2 MB body cap bounds them.
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
export const MAX_MESSAGE_CONTENT_CHARS = 256 * 1024;
export const MAX_TOTAL_CONTENT_CHARS = 1024 * 1024;
// Per-user chat rate limit (POST only; GET models is not limited).
export const RATE_LIMIT_REQUESTS = 60;
export const RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const DEFAULT_TIMEOUT_MS = 120000;

const EXT_ORIGIN = /^chrome-extension:\/\/[a-z]{32}$/;
const SITE_ORIGINS = new Set(['https://lbchub.site', 'https://www.lbchub.site']);
const ROLES = new Set(['system', 'developer', 'user', 'assistant', 'tool', 'function']);

export class ProxyError extends Error {
  status: number;
  code: string;
  type: string;
  constructor(status: number, code: string, message: string, type = 'invalid_request_error') {
    super(message);
    this.status = status;
    this.code = code;
    this.type = type;
  }
}

// Reflect only our own origins: the extension (any installed id) and
// lbchub.site. No credentials mode — auth is the Bearer session token,
// not a cookie (see lbcExtensionPlan for the verified-live background).
export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  if (EXT_ORIGIN.test(origin) || SITE_ORIGINS.has(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    };
  }
  return {};
}

// OpenAI-shaped errors, so OpenAI-compatible clients (the fork's
// provider) surface `message` instead of a bare status. `code` carries
// the stable LBC reason (e.g. signed_out) for our own UI/diagnostics.
export function errorResponse(
  req: Request,
  status: number,
  code: string,
  message: string,
  type?: string,
  extraHeaders?: Record<string, string>,
): Response {
  const errorType = type || (status === 401 ? 'authentication_error'
    : status === 429 ? 'rate_limit_error'
    : status >= 500 ? 'server_error' : 'invalid_request_error');
  return Response.json(
    { error: { message, type: errorType, code } },
    { status, headers: { ...corsHeaders(req), ...(extraHeaders || {}) } },
  );
}

// Fixed-window per-user rate limiter, in memory only. Limits: it lives in
// this function instance, so it resets on cold start and is NOT shared
// across Base44 instances/isolates — a determined caller spread over
// instances can exceed it. It is a cost/abuse brake, not a hard quota;
// a durable limit would need shared storage (Base44 entity / KV).
export function createRateLimiter(
  limit: number = RATE_LIMIT_REQUESTS,
  windowMs: number = RATE_LIMIT_WINDOW_MS,
  now: () => number = Date.now,
): { check(key: string): { allowed: boolean; retryAfterSeconds: number } } {
  const buckets = new Map<string, { windowStart: number; count: number }>();
  return {
    check(key: string) {
      const t = now();
      // Opportunistic prune so the map cannot grow without bound.
      if (buckets.size > 1000) {
        for (const [k, b] of buckets) if (t - b.windowStart >= windowMs) buckets.delete(k);
      }
      let bucket = buckets.get(key);
      if (!bucket || t - bucket.windowStart >= windowMs) {
        bucket = { windowStart: t, count: 0 };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      if (bucket.count > limit) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((bucket.windowStart + windowMs - t) / 1000)),
        };
      }
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

const defaultRateLimiter = createRateLimiter();

// Read the request body as text, refusing anything over MAX_BODY_BYTES.
// Content-Length is checked first; the streamed read enforces the cap even
// for chunked bodies that declare no length.
export async function readBodyCapped(req: Request, maxBytes: number = MAX_BODY_BYTES): Promise<string> {
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new ProxyError(413, 'request_too_large', `Request body exceeds the ${maxBytes}-byte limit.`);
  }
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new ProxyError(413, 'request_too_large', `Request body exceeds the ${maxBytes}-byte limit.`);
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

// Text length of one message's content: a plain string, or the text parts
// of a parts array. Non-text parts (images) do not count here.
function messageTextChars(content: any): number {
  return extractMessageText(content).length;
}

export function modelsList(): any {
  return {
    object: 'list',
    data: [{ id: LBC_ULTRA_MODEL, object: 'model', created: 0, owned_by: 'lbc' }],
  };
}

function cappedTokens(value: any): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.min(Math.floor(n), MAX_TOKENS_CAP);
}

function clamped(value: any, min: number, max: number): number | undefined {
  const n = Number(value);
  if (value === undefined || value === null || !Number.isFinite(n)) return undefined;
  return Math.min(Math.max(n, min), max);
}

// Build the upstream chat-completions body from a client body.
// - model is FORCED to LBC_ULTRA_MODEL whatever the client asked for;
// - allowlist passthrough only (messages/tools/tool_choice/stream and
//   the usual sampling knobs) — unknown fields, client-supplied keys
//   and identifiers are dropped, never forwarded;
// - max_tokens / max_completion_tokens capped at MAX_TOKENS_CAP. If
//   both arrive, max_completion_tokens wins and max_tokens is dropped
//   (newer OpenAI models reject the pair / the legacy name).
// Clamp a client-supplied reasoning effort to a value gpt-6.3-astra
// accepts ('low' | 'medium' | 'high' | 'xhigh'). A valid value passes
// through; anything else supplied - including the 'none' PR #87 used
// to force, and any unknown string - falls back to the default
// 'medium'. Nothing supplied stays nothing (the caller decides
// whether a default applies).
export function clampReasoningEffort(value: any): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const effort = String(value).trim().toLowerCase();
  if (VALID_REASONING_EFFORTS.includes(effort)) return effort;
  return DEFAULT_REASONING_EFFORT;
}

export function buildUpstreamBody(input: any): any {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ProxyError(400, 'invalid_request', 'Request body must be a JSON object.');
  }
  const messages = input.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new ProxyError(400, 'invalid_request', 'messages must be a non-empty array.');
  }
  if (messages.length > MAX_MESSAGES) {
    throw new ProxyError(400, 'invalid_request', `messages exceeds the ${MAX_MESSAGES}-message limit.`);
  }
  let totalContentChars = 0;
  for (const m of messages) {
    if (!m || typeof m !== 'object' || !ROLES.has(String(m.role || ''))) {
      throw new ProxyError(400, 'invalid_request', 'Each message needs a valid role.');
    }
    const chars = messageTextChars(m.content);
    if (chars > MAX_MESSAGE_CONTENT_CHARS) {
      throw new ProxyError(
        400,
        'invalid_request',
        `A message's text exceeds the ${MAX_MESSAGE_CONTENT_CHARS}-character limit.`,
      );
    }
    totalContentChars += chars;
    if (totalContentChars > MAX_TOTAL_CONTENT_CHARS) {
      throw new ProxyError(
        400,
        'invalid_request',
        `Message text exceeds the ${MAX_TOTAL_CONTENT_CHARS}-character total limit.`,
      );
    }
  }
  const body: any = { model: LBC_ULTRA_MODEL, messages };

  if (input.tools !== undefined) {
    if (!Array.isArray(input.tools) || input.tools.length > MAX_TOOLS) {
      throw new ProxyError(400, 'invalid_request', `tools must be an array of at most ${MAX_TOOLS}.`);
    }
    if (input.tools.length) body.tools = input.tools;
  }
  if (input.tool_choice !== undefined && body.tools) body.tool_choice = input.tool_choice;
  if (typeof input.parallel_tool_calls === 'boolean' && body.tools) {
    body.parallel_tool_calls = input.parallel_tool_calls;
  }
  const temperature = clamped(input.temperature, 0, 2);
  if (temperature !== undefined) body.temperature = temperature;
  const topP = clamped(input.top_p, 0, 1);
  if (topP !== undefined) body.top_p = topP;
  const frequencyPenalty = clamped(input.frequency_penalty, -2, 2);
  if (frequencyPenalty !== undefined) body.frequency_penalty = frequencyPenalty;
  const presencePenalty = clamped(input.presence_penalty, -2, 2);
  if (presencePenalty !== undefined) body.presence_penalty = presencePenalty;
  if (Number.isInteger(input.seed)) body.seed = input.seed;
  if (input.response_format && typeof input.response_format === 'object') {
    body.response_format = input.response_format;
  }
    // gpt-6.3-astra rejects reasoning_effort 'none' in Chat Completions
// ("Unsupported value: 'reasoning_effort' does not support 'none' with
// this model. Supported values are: 'low', 'medium', 'high', and
// 'xhigh'."). The 'none' forcing from PR #87 was wrong, so it is
// gone: a valid client value passes through, anything else supplied
// is clamped to the default 'medium', and a missing value stays
// missing. Tool requests never reach Chat Completions any more - the
// handler routes them to /v1/responses instead.
const effort = clampReasoningEffort(input.reasoning_effort);
if (effort !== undefined) body.reasoning_effort = effort;
  const maxCompletion = cappedTokens(input.max_completion_tokens);
  const maxTokens = cappedTokens(input.max_tokens);
  if (maxCompletion !== undefined) body.max_completion_tokens = maxCompletion;
  else if (maxTokens !== undefined) body.max_tokens = maxTokens;

  body.stream = input.stream === true;
  if (body.stream && input.stream_options && typeof input.stream_options === 'object') {
    body.stream_options = input.stream_options;
  }
  return body;
}

// Shape an upstream failure for the client. Upstream 401/403 means OUR
// server key was rejected — report 502, not 401, so the client does
// not blame the user's lbchub session token. The upstream message is
// passed through truncated; it never contains our key.
export function shapeUpstreamError(status: number, payload: any): { status: number; code: string; message: string } {
  const upstreamMessage = String(payload?.error?.message || '').slice(0, 500);
  if (status === 401 || status === 403) {
    return {
      status: 502,
      code: 'upstream_auth_failed',
      message: 'LBC provider key was rejected on the server. Check the OPENAI_API_KEY secret in Base44.',
    };
  }
  return {
    status,
    code: String(payload?.error?.code || 'upstream_error').slice(0, 64),
    message: upstreamMessage || `Upstream provider error (${status}).`,
  };
}

// deps: {
//   authenticate(req) -> user | null   (null / throw {status:401} = signed out)
//   apiKey: string | () -> string|Promise<string>   (server secret)
//   fetchFn?: typeof fetch
//   timeoutMs?: number
//   rateLimiter?: { check(key) } | false   (default: shared in-memory limiter)
//   maxBodyBytes?: number                  (default MAX_BODY_BYTES)
// }
// ---------------------------------------------------------------------------
// Chat Completions <-> /v1/responses translation (tool requests only).
//
// gpt-6.3-astra does not support function calling in Chat Completions at
// all: any request that carries tools (or tool history) is sent to
// POST /v1/responses instead, and the Responses payload is translated back
// into Chat Completions shape so the extension keeps working unchanged.
// No-tools requests keep going to /v1/chat/completions untouched.
//
// Reasoning items: the Responses API returns `reasoning` items in a
// response's output, and its own guide recommends replaying a previous
// response's full output (reasoning items included) on the next turn for
// continuity. This proxy deliberately does NOT do that. It is stateless
// and the extension keeps Chat Completions-shaped history, so there is no
// channel by which reasoning items could come back to us — the next turn
// arrives as plain messages again. The cost is that the model re-reasons
// from scratch each turn instead of continuing a reasoning chain; the
// benefit is that no reasoning state is ever persisted or replayed. If
// the extension ever sends `previous_response_id`, that is the hook to
// revisit this choice.
// ---------------------------------------------------------------------------

// Plain-text view of a Chat Completions message's content (string, or the
// concatenation of its text parts). Shared by the content caps above and
// by the Responses translation below.
export function extractMessageText(content: any): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  let text = '';
  for (const part of content) {
    if (part && typeof part === 'object' && typeof part.text === 'string') text += part.text;
  }
  return text;
}

// Chat Completions content parts -> Responses input content parts. Text
// parts become `input_text`; image parts become `input_image` (the
// Responses API takes the bare URL, not the { url } wrapper). Anything
// else is passed through unchanged (best effort).
function translateContentParts(content: any): any {
  if (typeof content === 'string' || !Array.isArray(content)) return content ?? '';
  return content.map((part: any) => {
    if (!part || typeof part !== 'object') return part;
    if (part.type === 'text') return { type: 'input_text', text: part.text ?? '' };
    if (part.type === 'image_url') {
      const url = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url;
      return { type: 'input_image', image_url: url };
    }
    return part;
  });
}

// Chat Completions function tool ({ type, function: { name, ... } }) ->
// Responses function tool (flattened: { type, name, ... }).
function translateFunctionTool(tool: any): any {
  if (!tool || typeof tool !== 'object') return tool;
  if (tool.type !== 'function' || !tool.function || typeof tool.function !== 'object') return tool;
  const out: any = { type: 'function', name: tool.function.name };
  if (tool.function.description !== undefined) out.description = tool.function.description;
  if (tool.function.parameters !== undefined) out.parameters = tool.function.parameters;
  if (tool.function.strict !== undefined) out.strict = tool.function.strict;
  return out;
}

// Chat Completions tool_choice -> Responses tool_choice. 'auto' / 'none' /
// 'required' pass through; { type: 'function', function: { name } } is
// flattened to { type: 'function', name }. Anything else is dropped.
function translateToolChoice(choice: any): any {
  if (typeof choice === 'string') return choice;
  if (choice && typeof choice === 'object' && choice.type === 'function') {
    const name = choice.function?.name ?? choice.name;
    if (typeof name === 'string') return { type: 'function', name };
  }
  return undefined;
}

// Chat Completions response_format -> Responses text.format. json_object
// and json_schema (with name/schema/strict) translate; 'text' maps to
// itself; anything else is dropped.
function translateResponseFormat(format: any): any {
  if (!format || typeof format !== 'object') return undefined;
  if (format.type === 'json_object') return { type: 'json_object' };
  if (format.type === 'text') return { type: 'text' };
  if (format.type === 'json_schema' && format.json_schema && typeof format.json_schema === 'object') {
    if (typeof format.json_schema.name !== 'string' || format.json_schema.schema === undefined) return undefined;
    const out: any = { type: 'json_schema', name: format.json_schema.name, schema: format.json_schema.schema };
    if (format.json_schema.strict !== undefined) out.strict = format.json_schema.strict;
    return out;
  }
  return undefined;
}

// One Chat Completions message -> zero or more /v1/responses input items,
// preserving history order:
// - system / developer / user: a message item with converted content.
// - assistant with text: a message item whose content is `output_text`
//   parts; each tool call becomes its own `function_call` item.
// - tool: a `function_call_output` item keyed by tool_call_id.
// - function (legacy): a `function_call_output` item keyed by a
//   deterministic call id derived from the function name (best effort —
//   legacy function-role history carries no call id).
export function translateChatMessageToResponsesItems(message: any): any[] {
  if (!message || typeof message !== 'object') return [];
  const role = message.role;
  if (role === 'system' || role === 'developer' || role === 'user') {
    return [{ role, content: translateContentParts(message.content) }];
  }
  if (role === 'assistant') {
    const items: any[] = [];
    const text = extractMessageText(message.content);
    if (text) items.push({ role: 'assistant', content: [{ type: 'output_text', text }] });
    for (const call of Array.isArray(message.tool_calls) ? message.tool_calls : []) {
      const fn = call?.function || {};
      items.push({
        type: 'function_call',
        call_id: call?.id,
        name: fn.name,
        arguments: typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments ?? {}),
      });
    }
    return items;
  }
  if (role === 'tool') {
    return [{
      type: 'function_call_output',
      call_id: message.tool_call_id || 'call_unknown',
      output: extractMessageText(message.content),
    }];
  }
  if (role === 'function') {
    return [{
      type: 'function_call_output',
      call_id: `call_${message.name || 'function'}`,
      output: extractMessageText(message.content),
    }];
  }
  return [];
}

// Chat Completions-shaped upstream body (as built by buildUpstreamBody)
// -> /v1/responses request body. reasoning_effort is always sent here
// as reasoning.effort, clamped to a value the model accepts (the chat
// body already clamped it; an absent value defaults to 'medium').
// Sampling knobs (temperature, top_p, penalties), seed, parallel_tool_calls
// and stream_options have no Responses equivalent for this model and are
// dropped rather than sent upstream to fail.
export function translateChatBodyToResponsesBody(chatBody: any): any {
  const items: any[] = [];
  for (const m of Array.isArray(chatBody.messages) ? chatBody.messages : []) {
    items.push(...translateChatMessageToResponsesItems(m));
  }
  const body: any = {
    model: LBC_ULTRA_MODEL,
    input: items,
    reasoning: { effort: chatBody.reasoning_effort || DEFAULT_REASONING_EFFORT },
  };
  if (Array.isArray(chatBody.tools) && chatBody.tools.length) {
    body.tools = chatBody.tools.map(translateFunctionTool);
  }
  const toolChoice = chatBody.tool_choice !== undefined ? translateToolChoice(chatBody.tool_choice) : undefined;
  if (toolChoice !== undefined) body.tool_choice = toolChoice;
  const maxOut = chatBody.max_completion_tokens ?? chatBody.max_tokens;
  if (maxOut !== undefined) body.max_output_tokens = maxOut;
  const format = translateResponseFormat(chatBody.response_format);
  if (format) body.text = { format };
  body.stream = chatBody.stream === true;
  return body;
}

// True when a request must go to /v1/responses: it carries function tools,
// or its history already contains tool calls / tool results (a follow-up
// turn after a tool call, even if this turn sends no new tools).
export function requestNeedsResponses(chatBody: any): boolean {
  if (Array.isArray(chatBody.tools) && chatBody.tools.length > 0) return true;
  for (const m of Array.isArray(chatBody.messages) ? chatBody.messages : []) {
    if (Array.isArray(m?.tool_calls) && m.tool_calls.length > 0) return true;
    if (m?.role === 'tool' || m?.role === 'function') return true;
  }
  return false;
}

// /v1/responses JSON payload -> Chat Completions JSON payload. Text comes
// from the message items' output_text parts; function_call items become
// tool_calls; reasoning items are intentionally ignored (see the note at
// the top of this section). Usage is remapped to prompt/completion/total
// tokens, keeping reasoning tokens in completion_tokens_details.
export function translateResponsesToChatCompletion(payload: any): any {
  if (!payload || typeof payload !== 'object') {
    throw new ProxyError(502, 'upstream_error', 'LBC Ultra provider returned an unreadable response.');
  }
  const output = Array.isArray(payload.output) ? payload.output : [];
  let content = '';
  let refusal = '';
  const toolCalls: any[] = [];
  for (const item of output) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'message') {
      for (const part of Array.isArray(item.content) ? item.content : []) {
        if (part?.type === 'output_text') content += part.text || '';
        else if (part?.type === 'refusal') refusal += part.refusal || '';
      }
    } else if (item.type === 'function_call') {
      toolCalls.push({
        id: item.call_id || item.id,
        type: 'function',
        function: {
          name: item.name,
          arguments: typeof item.arguments === 'string' ? item.arguments : JSON.stringify(item.arguments ?? {}),
        },
      });
    }
  }
  const message: any = { role: 'assistant', content };
  if (refusal) message.refusal = refusal;
  if (toolCalls.length) message.tool_calls = toolCalls;
  const finishReason = toolCalls.length ? 'tool_calls' : payload.status === 'incomplete' ? 'length' : 'stop';
  const usageIn = payload.usage || {};
  const usage: any = {
    prompt_tokens: usageIn.input_tokens ?? 0,
    completion_tokens: usageIn.output_tokens ?? 0,
    total_tokens: usageIn.total_tokens ?? (usageIn.input_tokens ?? 0) + (usageIn.output_tokens ?? 0),
  };
  const reasoningTokens = usageIn.output_tokens_details?.reasoning_tokens;
  if (typeof reasoningTokens === 'number') usage.completion_tokens_details = { reasoning_tokens: reasoningTokens };
  return {
    id: payload.id || 'chatcmpl-responses',
    object: 'chat.completion',
    created: payload.created_at ?? Math.floor(Date.now() / 1000),
    model: payload.model || LBC_ULTRA_MODEL,
    choices: [{ index: 0, message, finish_reason: finishReason }],
    usage,
  };
}

// Stateful translator for one /v1/responses SSE event stream -> Chat
// Completions SSE chunks. Feed it parsed event objects in order; it
// returns the Chat SSE lines (`data: {...}\n\n`, plus a final
// `data: [DONE]`) for each event. finish() flushes the closing chunk and
// [DONE] if the stream ended without a response.completed event.
//
// Event mapping (Responses -> Chat):
// - response.created -> an opening chunk with delta.role = 'assistant'.
// - response.output_text.delta -> a chunk with delta.content.
// - response.output_item.added for a function_call -> a chunk carrying
//   the call's id and name (Chat streaming convention: id/name arrive
//   on the first chunk for a call, argument text follows).
// - response.function_call_arguments.delta -> a chunk carrying the
//   argument text for that call index.
// - response.completed -> a closing chunk with finish_reason 'stop' (or
//   'tool_calls' when a function call was emitted) and usage, then [DONE].
// - response.incomplete -> closing chunk with 'length' when the model
//   ran out of output tokens, else 'stop', then [DONE].
// - response.failed -> closing chunk with 'stop', then [DONE] (best
//   effort: a failed stream has no Chat-shaped error chunk to send).
// - response.output_text.done / response.function_call_arguments.done /
//   response.output_item.done / reasoning deltas -> no chunk of their own.
export function createResponsesSseTranslator(): {
  pushEvent: (event: any) => string[];
  finish: () => string[];
} {
  let responseId = '';
  let model = LBC_ULTRA_MODEL;
  let created = Math.floor(Date.now() / 1000);
  let roleSent = false;
  let finished = false;
  let sawFunctionCall = false;
  const calls = new Map<number, { id?: string; name?: string }>();

  function chunk(delta: any, finishReason?: string | null, usage?: any): string {
    const out: any = {
      id: responseId || 'chatcmpl-responses',
      object: 'chat.completion.chunk',
      created,
      model,
      choices: [{ index: 0, delta, finish_reason: finishReason ?? null }],
    };
    if (usage !== undefined) out.usage = usage;
    return `data: ${JSON.stringify(out)}\n\n`;
  }
  function ensureRole(): string[] {
    if (roleSent) return [];
    roleSent = true;
    return [chunk({ role: 'assistant' })];
  }
  function finishChunk(finishReason: string, usage?: any): string[] {
    if (finished) return [];
    finished = true;
    const lines = ensureRole();
    lines.push(chunk({}, finishReason, usage));
    lines.push('data: [DONE]\n\n');
    return lines;
  }
  function mapUsage(usage: any): any {
    if (!usage || typeof usage !== 'object') return undefined;
    return {
      prompt_tokens: usage.input_tokens ?? 0,
      completion_tokens: usage.output_tokens ?? 0,
      total_tokens: usage.total_tokens ?? (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0),
    };
  }

  return {
    pushEvent(event: any): string[] {
      if (!event || typeof event !== 'object' || finished) return [];
      const type = event.type;
      if (type === 'response.created' && event.response) {
        responseId = event.response.id || responseId;
        model = event.response.model || model;
        if (typeof event.response.created_at === 'number') created = event.response.created_at;
        return ensureRole();
      }
      if (type === 'response.output_item.added' && event.item) {
        const lines = ensureRole();
        if (event.item.type === 'function_call') {
          sawFunctionCall = true;
          calls.set(event.output_index, { id: event.item.call_id, name: event.item.name });
          lines.push(chunk({
            tool_calls: [{
              index: event.output_index,
              id: event.item.call_id,
              type: 'function',
              function: { name: event.item.name, arguments: '' },
            }],
          }));
        }
        return lines;
      }
      if (type === 'response.output_text.delta') {
        const lines = ensureRole();
        if (event.delta) lines.push(chunk({ content: event.delta }));
        return lines;
      }
      if (type === 'response.function_call_arguments.delta') {
        const lines = ensureRole();
        if (event.delta) {
          lines.push(chunk({
            tool_calls: [{ index: event.output_index, type: 'function', function: { arguments: event.delta } }],
          }));
        }
        return lines;
      }
      if (type === 'response.completed' && event.response) {
        return finishChunk(sawFunctionCall ? 'tool_calls' : 'stop', mapUsage(event.response.usage));
      }
      if (type === 'response.incomplete' && event.response) {
        const reason = event.response.incomplete_details?.reason === 'max_output_tokens' ? 'length' : 'stop';
        return finishChunk(reason, mapUsage(event.response.usage));
      }
      if (type === 'response.failed') {
        return finishChunk('stop', event.response ? mapUsage(event.response.usage) : undefined);
      }
      return [];
    },
    finish(): string[] {
      return finishChunk(sawFunctionCall ? 'tool_calls' : 'stop');
    },
  };
}

// Whole-text version of the translator above, for tests and for any
// caller holding a complete Responses SSE payload.
export function translateResponsesSseText(sseText: string): string {
  const translator = createResponsesSseTranslator();
  const lines: string[] = [];
  for (const rawEvent of String(sseText ?? '').split(/\n\s*\n/)) {
    for (const line of rawEvent.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        lines.push(...translator.pushEvent(JSON.parse(data)));
      } catch { /* skip malformed SSE data */ }
    }
  }
  lines.push(...translator.finish());
  return lines.join('');
}

// Streaming version: reads a Responses SSE ReadableStream and returns a
// ReadableStream of Chat Completions SSE chunks, translating event by
// event without buffering the whole response.
export function translateResponsesStreamToChatStream(upstreamBody: any): ReadableStream {
  const translator = createResponsesSseTranslator();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let buffer = '';
  function feed(text: string): string[] {
    const out: string[] = [];
    buffer += text;
    let idx = buffer.indexOf('\n\n');
    while (idx >= 0) {
      const rawEvent = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      for (const line of rawEvent.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          out.push(...translator.pushEvent(JSON.parse(data)));
        } catch { /* skip malformed SSE data */ }
      }
      idx = buffer.indexOf('\n\n');
    }
    return out;
  }
  return new ReadableStream({
    async start(controller: any) {
      const reader = upstreamBody.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          for (const line of feed(decoder.decode(value, { stream: true }))) {
            controller.enqueue(encoder.encode(line));
          }
        }
        for (const line of feed(decoder.decode())) {
          controller.enqueue(encoder.encode(line));
        }
        if (buffer.trim()) {
          const rest = buffer;
          buffer = '';
          for (const line of rest.split('\n')) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const data = trimmed.slice(5).trim();
            if (!data || data === '[DONE]') continue;
            try {
              for (const out of translator.pushEvent(JSON.parse(data))) controller.enqueue(encoder.encode(out));
            } catch { /* skip malformed SSE data */ }
          }
        }
        for (const line of translator.finish()) {
          controller.enqueue(encoder.encode(line));
        }
      } finally {
        try { reader.releaseLock(); } catch { /* already released */ }
      }
      controller.close();
    },
  });
}

export async function handleLbcUltraChat(req: Request, deps: any): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== 'POST' && req.method !== 'GET') {
    return errorResponse(req, 405, 'method_not_allowed', 'Use POST for chat completions, GET for the models list.');
  }

  let user: any = null;
  try {
    user = await deps.authenticate(req);
  } catch (e: any) {
    if (e?.status === 401) user = null;
    else return errorResponse(req, 502, 'auth_unavailable', 'Could not verify your lbchub.site session. Try again.');
  }
  if (!user) {
    return errorResponse(req, 401, 'signed_out', 'Sign in at lbchub.site and use your session token as the provider key.');
  }

  // Base44 functions are a single path, so the OpenAI-style
  // GET /models is served as a body-less GET on this same function.
  if (req.method === 'GET') {
    return Response.json(modelsList(), { headers: corsHeaders(req) });
  }

  // Per-user rate limit on chat calls (in-memory; see createRateLimiter).
  const rateLimiter = deps.rateLimiter === false ? null : deps.rateLimiter || defaultRateLimiter;
  if (rateLimiter) {
    const key = String(user.id || user.email || 'unknown');
    const verdict = rateLimiter.check(key);
    if (!verdict.allowed) {
      return errorResponse(
        req,
        429,
        'rate_limited',
        'Too many chat requests. Wait a moment and try again.',
        undefined,
        { 'Retry-After': String(verdict.retryAfterSeconds) },
      );
    }
  }

  let input: any;
  try {
    const text = await readBodyCapped(req, deps.maxBodyBytes ?? MAX_BODY_BYTES);
    input = JSON.parse(text);
  } catch (e: any) {
    if (e instanceof ProxyError) return errorResponse(req, e.status, e.code, e.message, e.type);
    return errorResponse(req, 400, 'invalid_request', 'Request body must be valid JSON.');
  }

  let body: any;
  try {
    body = buildUpstreamBody(input);
  } catch (e: any) {
    if (e instanceof ProxyError) return errorResponse(req, e.status, e.code, e.message, e.type);
    return errorResponse(req, 400, 'invalid_request', 'Invalid chat completion request.');
  }

  const apiKey = String(typeof deps.apiKey === 'function' ? await deps.apiKey() : deps.apiKey || '').trim();
  if (!apiKey) {
    return errorResponse(req, 503, 'provider_not_configured', 'LBC Ultra provider is not set up on the server (OPENAI_API_KEY secret missing).');
  }

  // Tool requests go to /v1/responses: Chat Completions does not support
  // function calling with gpt-6.3-astra at all. The request is translated
  // there and the response is translated back into Chat Completions shape
  // below, so the extension keeps working unchanged.
  const useResponses = requestNeedsResponses(body);
  const upstreamUrl = useResponses ? UPSTREAM_RESPONSES_URL : UPSTREAM_CHAT_COMPLETIONS_URL;
  const upstreamBody = useResponses ? translateChatBodyToResponsesBody(body) : body;
  const fetchFn = deps.fetchFn || fetch;
  let upstream: Response;
  try {
    upstream = await fetchFn(upstreamUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(upstreamBody),
      signal: AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (e: any) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
      return errorResponse(req, 504, 'upstream_timeout', 'LBC Ultra provider timed out. Try again.');
    }
    return errorResponse(req, 502, 'upstream_unreachable', 'Could not reach the LBC Ultra provider. Try again.');
  }

  if (!upstream.ok) {
    const payload: any = await upstream.json().catch(() => ({}));
    const shaped = shapeUpstreamError(upstream.status, payload);
    return errorResponse(req, shaped.status, shaped.code, shaped.message);
  }

  if (body.stream) {
    if (useResponses) {
      // Translate the Responses SSE event stream into Chat Completions
      // chunks as it flows; do not buffer it.
      return new Response(translateResponsesStreamToChatStream(upstream.body), {
        status: upstream.status,
        headers: {
          ...corsHeaders(req),
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      });
    }
    // Pass the SSE stream straight through; do not buffer it.
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        ...corsHeaders(req),
        'Content-Type': upstream.headers.get('content-type') || 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
    });
  }

  const payload: any = await upstream.json().catch(() => null);
  if (!payload) {
    return errorResponse(req, 502, 'upstream_error', 'LBC Ultra provider returned an unreadable response.');
  }
  if (useResponses) {
    return Response.json(translateResponsesToChatCompletion(payload), { status: upstream.status, headers: corsHeaders(req) });
  }
  return Response.json(payload, { status: upstream.status, headers: corsHeaders(req) });
}
