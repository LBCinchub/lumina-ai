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
// (tests/lbcUltraChat.test.mjs). The entry file wires real Base44 auth
// and secrets into handleLbcUltraChat.

import { OPENAI_DIRECT_MODEL } from './openAiAgent.ts';

// Single source for the model id (openAiAgent.ts); re-exported under
// the proxy's established name.
export const LBC_ULTRA_MODEL = OPENAI_DIRECT_MODEL;
export const UPSTREAM_CHAT_COMPLETIONS_URL = 'https://api.openai.com/v1/chat/completions';
export const MAX_TOKENS_CAP = 8192;
export const MAX_MESSAGES = 500;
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
  if (typeof content === 'string') return content.length;
  if (Array.isArray(content)) {
    let n = 0;
    for (const part of content) {
      if (part && typeof part === 'object' && typeof part.text === 'string') n += part.text.length;
    }
    return n;
  }
  return 0;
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
    // gpt-6.3-astra rejects function tools combined with any non-'none'
  // reasoning_effort in Chat Completions ("function tools conflict with
  // the default 'reasoning_effort'"). Dropping the field is NOT enough —
  // the conflict is with the default value — so whenever tools are
  // present we force 'none' upstream. Without tools the client's value
  // passes through unchanged. (No /v1/responses routing needed.)
  if (body.tools) {
    body.reasoning_effort = 'none';
  } else if (typeof input.reasoning_effort === 'string' && input.reasoning_effort) {
    body.reasoning_effort = input.reasoning_effort.slice(0, 32);
  }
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

  const fetchFn = deps.fetchFn || fetch;
  let upstream: Response;
  try {
    upstream = await fetchFn(UPSTREAM_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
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
  return Response.json(payload, { status: upstream.status, headers: corsHeaders(req) });
}
