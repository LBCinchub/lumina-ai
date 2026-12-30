// OpenAI managed agent (GPT-6.3 Astra) — server-side only.
// Secrets: OPENAI_API_KEY (required to enable), AGENT_ID (optional
// override; OPENAI_AGENT_ID accepted as alias; defaults to the owner's
// LBC Ultra agent). Never in frontend code.
// Any failure throws so callers fall back to the LBC API.
export const DEFAULT_OPENAI_AGENT_ID = 'agent_6b3054aefc7c81918c9342859091122b';
const BASE = 'https://api.openai.com/v1/agents/sessions';

async function secret(name: string): Promise<string> {
  try { const r: any = await import('base44:runtime'); const v = r?.secrets?.get?.(name); if (v) return String(v).trim(); } catch (_) {}
  try { return ((globalThis as any).Deno?.env?.get?.(name) || '').trim(); } catch { return ''; }
}
// Owner may paste a secret with surrounding quotes/spaces — strip them
// so a quoted value does not silently 401 and mask as "agent down".
const clean = (v: unknown) => String(v || '').trim().replace(/^["']|["']$/g, '').trim();
export async function openAiAgentConfig(env?: Record<string,string>) {
  const key = clean(env ? env.OPENAI_API_KEY : await secret('OPENAI_API_KEY'));
  // AGENT_ID is the owner's secret name; OPENAI_AGENT_ID kept as alias.
  const agentId = clean(env ? (env.AGENT_ID || env.OPENAI_AGENT_ID)
    : (await secret('AGENT_ID') || await secret('OPENAI_AGENT_ID')));
  return { key, agentId: agentId || DEFAULT_OPENAI_AGENT_ID };
}
export function agentInput(prompt: string, images: string[] = []) {
  if (!images.length) return prompt;
  return [{ role: 'user', type: 'message', content: [
    ...images.slice(0,3).map(image_url => ({ type: 'input_image', image_url })),
    { type: 'input_text', text: prompt },
  ]}];
}
// Split assistant messages by phase: only a final_answer (or a legacy
// unphased message) can ever be the answer. Commentary/analysis-phase
// text ("Let me look at that photo…") is progress narration, never a
// reply — returning it from a failed/cancelled session was the PR #77
// reviewer failure.
export function extractAgentAnswer(payload: any): { final: string; unphased: string } {
  const items = Array.isArray(payload) ? payload : (payload?.data || payload?.items || []);
  let final = ''; let unphased = '';
  for (const item of items) {
    if (item?.type !== 'message' || item?.role !== 'assistant') continue;
    const text = (Array.isArray(item.content) ? item.content : [{type:'output_text',text:String(item.content||'')}]).filter((c:any)=>c?.type==='output_text' || c?.type==='text').map((c:any)=>c.text||'').join('').trim();
    if (!text) continue;
    if (item.phase === 'final_answer') { if (!final) final = text; }
    else if (!item.phase) unphased = text;
    // Any other explicit phase (commentary, analysis, …) is not an answer.
  }
  return { final, unphased };
}
export function extractAgentText(payload: any): string {
  const { final, unphased } = extractAgentAnswer(payload);
  return final || unphased;
}
export async function invokeOpenAiAgent(prompt: string, opts: any = {}): Promise<string> {
  const fetchFn = opts.fetchFn || fetch;
  const { key, agentId } = opts.config || await openAiAgentConfig(opts.env);
  if (!key) throw new Error('OPENAI_API_KEY not configured');
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'OpenAI-Beta': 'agents=v1' };
  const timeoutMs = opts.timeoutMs ?? 60000;
  const deadline = Date.now() + timeoutMs;
  const create = await fetchFn(BASE, { method:'POST', headers, signal: AbortSignal.timeout(Math.min(30000, timeoutMs)),
    body: JSON.stringify({ agent_id: agentId, input: agentInput(prompt, opts.images || []) }) });
  const session: any = await create.json().catch(()=>({}));
  if (!create.ok || !session?.id) throw new Error(`OpenAI agent session failed (${create.status})`);
  const sleep = opts.sleep || ((ms:number)=>new Promise(r=>setTimeout(r,ms)));
  while (Date.now() < deadline) {
    // Poll fetches must not overshoot the caller's deadline.
    const pollSignal = () => AbortSignal.timeout(Math.max(1000, Math.min(15000, deadline - Date.now())));
    const [sRes, iRes] = await Promise.all([
      fetchFn(`${BASE}/${encodeURIComponent(session.id)}`, { headers, signal: pollSignal() }),
      fetchFn(`${BASE}/${encodeURIComponent(session.id)}/items?limit=500`, { headers, signal: pollSignal() }),
    ]);
    const s: any = await sRes.json().catch(()=>({}));
    const items: any = await iRes.json().catch(()=>({}));
    if (!sRes.ok) throw new Error(`OpenAI agent status failed (${sRes.status})`);
    if (!iRes.ok) throw new Error(`OpenAI agent items failed (${iRes.status})`);
    const { final, unphased } = extractAgentAnswer(items);
    const answer = final || unphased;
    // Only a successfully finished session returns an answer: 'completed'
    // (may end there instead of returning to 'idle') or 'idle' awaiting
    // input, and only final/unphased text — never commentary.
    if (s.status === 'completed' || s.status === 'idle') {
      if (answer) return answer;
      throw new Error(`OpenAI agent ${s.status} with no final answer`);
    }
    // Every other terminal status throws so callers fall back to the LBC
    // API — even if text is present, a failed/cancelled/expired session's
    // last message is commentary or a partial, not a trustworthy reply.
    if (['failed','cancelled','expired','requires_action'].includes(s.status)) {
      throw new Error(`OpenAI agent session ${s.status}`);
    }
    await sleep(Math.min(opts.pollMs ?? 1500, Math.max(0, deadline - Date.now())));
  }
  try { await fetchFn(`${BASE}/${encodeURIComponent(session.id)}/events`, { method:'POST', headers, signal: AbortSignal.timeout(1500), body: JSON.stringify([{ type:'agent.session.input.cancel' }]) }); } catch (_) {}
  throw new Error('OpenAI agent session timed out');
}

// ---------------------------------------------------------------------------
// Direct OpenAI Responses API (same OPENAI_API_KEY secret, same
// gpt-6.3-astra model as lbcUltraChatProxy's LBC_ULTRA_MODEL).
//
// Why direct, alongside the managed agent above: live failures showed
// (1) keyless DDG/Bing scraping from Base44 egress returns captcha/403,
// so tire-price search found zero citable sources, and (2) photo vision
// failed through the agent session layer AND the LBC API. A direct
// Responses call with the web_search tool / input_image bypasses both
// the scraper egress problem and the agent-session payload layer, using
// the owner's existing key — no Base44 integration credits, no new
// secret. Failures throw a coded error (status/code only, never the key
// or prompt) so callers fall back honestly and can record which stage
// died.
export const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';
export const OPENAI_DIRECT_MODEL = 'gpt-6.3-astra';

export interface OpenAiSearchSource { title: string; url: string; snippet: string }

function openAiError(message: string, status: number, code: string): Error {
  const e: any = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}

// Text of a Responses payload: top-level output_text, else the
// output_text parts of assistant message items. Commentary/other item
// types are never treated as the answer.
export function extractResponsesText(payload: any): string {
  if (typeof payload?.output_text === 'string' && payload.output_text.trim()) return payload.output_text.trim();
  const parts: string[] = [];
  for (const item of Array.isArray(payload?.output) ? payload.output : []) {
    if (item?.type !== 'message') continue;
    for (const c of Array.isArray(item.content) ? item.content : []) {
      if ((c?.type === 'output_text' || c?.type === 'text') && typeof c.text === 'string') parts.push(c.text);
    }
  }
  return parts.join('\n').trim();
}

// Map a web_search Responses payload into citable sources. ONLY URLs
// the API actually returned are used: url_citation annotations on the
// output text (snippet = the cited sentence context, so a price next
// to its citation survives into the source) and the web_search_call
// action's source list. Nothing is fabricated; a payload with no
// returned URLs yields no sources and the caller degrades/falls back.
// Normalize a provider-returned URL or reject it: http(s) only, no
// embedded credentials, no spaces/control chars, no private/reserved
// hosts (a citation must never point at an internal address).
function normalizeSourceUrl(rawUrl: unknown): { url: string; host: string } | null {
  const raw = String(rawUrl || '').trim();
  if (!raw || /[\s\u0000-\u001f\u007f]/.test(raw)) return null;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 240) return null;
  }
  if (host.includes(':') && (/^::1$/.test(host) || /^f[cd]/.test(host) || /^fe[89ab]/.test(host))) return null;
  u.hash = '';
  return { url: u.href, host };
}
// Snippet for one citation: only its own sentence, clipped so it never
// includes a neighbouring citation's span — a ±N-char window put the
// other retailer's price into each source's snippet (cross-contamination
// the synthesis model then attributes to the wrong retailer).
function citationSnippet(text: string, start: number, end: number, spans: Array<[number, number]>): string {
  const lo = Math.max(0, Math.min(start, text.length));
  const hi = Math.max(lo, Math.min(end, text.length));
  let from = lo;
  while (from > 0 && !/[.!?\n]/.test(text[from - 1])) from--;
  let to = hi;
  while (to < text.length && !/[.!?\n]/.test(text[to])) to++;
  if (to < text.length && text[to] !== '\n') to++; // keep the sentence terminator
  for (const [s2, e2] of spans) {
    if (e2 <= lo && e2 > from) from = e2;
    if (s2 >= hi && s2 < to) to = s2;
  }
  return text.slice(from, Math.min(to, from + 400)).replace(/\s+/g, ' ').trim();
}
export function parseOpenAiSearchResponse(payload: any): { text: string; sources: OpenAiSearchSource[] } {
  const byKey = new Map<string, { src: OpenAiSearchSource; annotated: boolean }>();
  const add = (url: unknown, title: unknown, snippet: string, annotated: boolean) => {
    const norm = normalizeSourceUrl(url);
    if (!norm) return;
    const key = norm.url.replace(/\/$/, '');
    const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { src: { title: cleanTitle || norm.host, url: norm.url, snippet: snippet.slice(0, 400) }, annotated });
    } else {
      if (cleanTitle && cleanTitle.length > existing.src.title.length) existing.src.title = cleanTitle;
      if (snippet.length > existing.src.snippet.length) existing.src.snippet = snippet.slice(0, 400);
      existing.annotated = existing.annotated || annotated;
    }
  };
  let text = '';
  for (const item of Array.isArray(payload?.output) ? payload.output : []) {
    if (item?.type === 'web_search_call') {
      for (const s of Array.isArray(item?.action?.sources) ? item.action.sources : []) {
        add(s?.url, s?.title, '', false);
      }
      continue;
    }
    if (item?.type !== 'message') continue;
    for (const c of Array.isArray(item.content) ? item.content : []) {
      if ((c?.type !== 'output_text' && c?.type !== 'text') || typeof c.text !== 'string') continue;
      text += (text ? '\n' : '') + c.text;
      const anns = (Array.isArray(c.annotations) ? c.annotations : []).filter((a: any) => a?.type === 'url_citation');
      const spans: Array<[number, number]> = anns.map((a: any) => [
        Number.isInteger(a.start_index) ? a.start_index : 0,
        Number.isInteger(a.end_index) ? a.end_index : (Number.isInteger(a.start_index) ? a.start_index : 0),
      ]);
      anns.forEach((a: any, i: number) => {
        add(a.url, a.title, citationSnippet(c.text, spans[i][0], spans[i][1], spans), true);
      });
    }
  }
  if (!text) text = extractResponsesText(payload);
  // Annotated sources (snippet carries the cited fact/price) outrank
  // bare web_search_call sources, so the cap can never drop the price
  // sources behind empty call-only entries. Stable within each group.
  const ranked = [...byKey.values()]
    .map((v, i) => ({ ...v, i }))
    .sort((a, b) => Number(b.annotated) - Number(a.annotated) || a.i - b.i);
  return { text, sources: ranked.slice(0, 8).map(v => v.src) };
}

async function openAiResponses(body: any, opts: any, stage: string): Promise<any> {
  const fetchFn = opts.fetchFn || fetch;
  const key = clean(opts.key ?? opts.config?.key ?? (opts.env ? opts.env.OPENAI_API_KEY : await secret('OPENAI_API_KEY')));
  if (!key) throw openAiError('OPENAI_API_KEY not configured', 503, 'openai_not_configured');
  let res: any;
  try {
    res = await fetchFn(OPENAI_RESPONSES_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30000),
      body: JSON.stringify(body),
    });
  } catch (e: any) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw openAiError(`OpenAI ${stage} ${timedOut ? 'timed out' : 'unreachable'}`, timedOut ? 504 : 502,
      timedOut ? `openai_${stage}_timeout` : `openai_${stage}_unreachable`);
  }
  const payload: any = await res.json().catch(() => null);
  // Provider error codes land in stage diagnostics/logs: keep only
  // [a-z0-9_-] so a hostile/odd code cannot inject log text.
  const sanitizeCode = (v: unknown, fallback: string) =>
    String(v || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64) || fallback;
  if (!res.ok) {
    // Status + provider error code only — never the key, prompt or image.
    const code = sanitizeCode(payload?.error?.code || payload?.error?.type, `http_${res.status}`);
    throw openAiError(`OpenAI ${stage} failed (${res.status})`, res.status, `openai_${stage}_${code}`);
  }
  if (!payload) throw openAiError(`OpenAI ${stage} returned an unreadable response`, 502, `openai_${stage}_unreadable`);
  // HTTP 200 can still carry a failed/incomplete response object.
  const status = String(payload?.status || '').toLowerCase();
  if (payload?.error || ['failed', 'incomplete', 'cancelled', 'canceled'].includes(status)) {
    const code = sanitizeCode(payload?.error?.code || payload?.incomplete_details?.reason || status, 'failed');
    throw openAiError(`OpenAI ${stage} ${status || 'failed'}`, 502, `openai_${stage}_${code}`);
  }
  return payload;
}

// Live web search via the Responses web_search tool. The query is the
// already-cleaned topical query; the model is told to report only what
// sources say (prices with currency + retailer when present) and to
// cite inline, which is what produces the url_citation annotations
// parsed above. Returns sources only — synthesis/citation validation
// stays with the existing liveSearch/lbcAi path.
export async function openAiWebSearch(query: string, opts: any = {}): Promise<OpenAiSearchSource[]> {
  const q = String(query || '').trim().slice(0, 300);
  if (!q) return [];
  const payload = await openAiResponses({
    model: opts.model || OPENAI_DIRECT_MODEL,
    tools: [{
      type: 'web_search',
      user_location: { type: 'approximate', country: 'CA', timezone: opts.timezone || 'America/Toronto' },
    }],
    tool_choice: 'required',
    input: `Search the web for: ${q}\n\nReport only facts the sources actually state. For prices, give the exact price, currency and retailer/seller for each. Cite every fact inline with its source. If sources disagree or a price is not shown, say so plainly — never invent a price, retailer or link.`,
  // Default 30s per attempt (Move 1: was 25s — the Dec 27, 2026 live
  // failure was openai_search_timeout at 25s). hostedLiveSearch caps
  // this by the turn budget and retries once on transient failures.
  }, { ...opts, timeoutMs: opts.timeoutMs ?? 30000 }, 'search');
  return parseOpenAiSearchResponse(payload).sources;
}

// Direct vision via Responses input_image (data URLs, same shape the
// agent stage sends). Bypasses the managed-agent session layer, which
// is one of the two upstreams that failed live; same key and model.
export async function openAiVision(prompt: string, images: string[], opts: any = {}): Promise<string> {
  const imgs = (Array.isArray(images) ? images : []).filter(u => typeof u === 'string' && u).slice(0, 3);
  if (!imgs.length) throw openAiError('No image supplied to OpenAI vision', 400, 'openai_vision_no_image');
  const payload = await openAiResponses({
    model: opts.model || OPENAI_DIRECT_MODEL,
    input: [{ role: 'user', content: [
      ...imgs.map(image_url => ({ type: 'input_image', image_url })),
      { type: 'input_text', text: String(prompt || '') },
    ] }],
  }, { ...opts, timeoutMs: opts.timeoutMs ?? 30000 }, 'vision');
  const text = extractResponsesText(payload);
  if (!text) throw openAiError('OpenAI vision returned no text', 502, 'openai_vision_empty');
  return text;
}
